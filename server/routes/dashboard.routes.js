import express from 'express'
import { listItems } from '../services/inventory.service.js'
import { listKits } from '../services/kit.service.js'
import { listAssignments, listTransactions } from '../services/transaction.service.js'

export function createDashboardRouter(db, { requireAuth }) {
  const router = express.Router()

  router.use(requireAuth)

  router.get('/', (req, res) => {
    const { items } = listItems(db, { page: 1, limit: 10000 })
    const kits = listKits(db, {})

    let totalOnHand = 0
    let totalAvailable = 0
    let totalAllocated = 0
    let totalUnderRepair = 0
    const lowStockItems = []
    const categorySummaryMap = new Map()

    for (const item of items) {
      totalOnHand += item.quantity_on_hand
      totalAvailable += item.available_quantity
      totalAllocated += item.allocated_quantity
      totalUnderRepair += item.under_repair_quantity

      if (item.is_low_stock) {
        lowStockItems.push(item)
      }

      const existingCat = categorySummaryMap.get(item.category) || {
        category: item.category,
        on_hand: 0,
        available: 0,
        allocated: 0,
      }
      existingCat.on_hand += item.quantity_on_hand
      existingCat.available += item.available_quantity
      existingCat.allocated += item.allocated_quantity
      categorySummaryMap.set(item.category, existingCat)
    }

    const activeAssignments = listAssignments(db, { status: 'Active' })
    const overdueAssignments = activeAssignments.filter((a) => Boolean(a.is_overdue))

    const checkedOutUnitsOrItems = activeAssignments
      .filter((a) => a.resource_type !== 'kit')
      .reduce((sum, a) => sum + a.quantity_outstanding, 0)

    const kitsInStock = kits.filter((k) => k.status === 'In Stock').length
    const kitsInProject = kits.filter((k) => k.status === 'In Project').length
    const kitsIncomplete = kits.filter((k) => k.completeness === 'Missing Parts').length
    const kitsUnderRepair = kits.filter((k) => k.status === 'Under Repair').length

    const activeProjects = db.prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) AS member_count,
        (SELECT COUNT(*) FROM assignments a WHERE a.project_id = p.id AND a.status = 'Active') AS active_assignment_count
      FROM projects p
      WHERE p.status = 'Active'
      ORDER BY p.id DESC
      LIMIT 6
    `).all()

    const totalActiveProjects = db.prepare("SELECT COUNT(*) AS count FROM projects WHERE status = 'Active'").get().count

    const pendingRequests = req.user.has_staff_privileges
      ? db.prepare(`
          SELECT r.*, req_u.name AS requester_name, i.name AS item_name, k.name AS kit_name, p.title AS project_title
          FROM requests r
          JOIN users req_u ON req_u.id = r.requester_id
          LEFT JOIN items i ON i.id = r.item_id
          LEFT JOIN kits k ON k.id = r.kit_id
          LEFT JOIN projects p ON p.id = r.project_id
          WHERE r.status = 'Pending'
          ORDER BY r.id DESC
          LIMIT 8
        `).all()
      : db.prepare(`
          SELECT r.*, req_u.name AS requester_name, i.name AS item_name, k.name AS kit_name, p.title AS project_title
          FROM requests r
          JOIN users req_u ON req_u.id = r.requester_id
          LEFT JOIN items i ON i.id = r.item_id
          LEFT JOIN kits k ON k.id = r.kit_id
          LEFT JOIN projects p ON p.id = r.project_id
          WHERE r.requester_id = ? AND r.status IN ('Pending', 'Approved')
          ORDER BY r.id DESC
          LIMIT 8
        `).all(req.user.id)

    const pendingUsersCount = req.user.has_staff_privileges
      ? db.prepare("SELECT COUNT(*) AS count FROM users WHERE status = 'pending'").get().count
      : 0

    const recentActivities = listTransactions(db, 10)

    res.json({
      ok: true,
      data: {
        summary: {
          total_item_types: items.length,
          total_on_hand: totalOnHand,
          total_available: totalAvailable,
          total_allocated: totalAllocated,
          checked_out_items: checkedOutUnitsOrItems,
          in_projects_assignments: activeAssignments.length,
          total_under_repair: totalUnderRepair,
          low_stock_count: lowStockItems.length,
          overdue_count: overdueAssignments.length,
          active_projects_count: totalActiveProjects,
          total_kits: kits.length,
          kits_in_stock: kitsInStock,
          kits_in_project: kitsInProject,
          kits_incomplete: kitsIncomplete,
          kits_under_repair: kitsUnderRepair,
          pending_requests_count: pendingRequests.length,
          pending_users_count: pendingUsersCount,
        },
        low_stock_items: lowStockItems.slice(0, 10),
        overdue_assignments: overdueAssignments.slice(0, 10),
        active_projects: activeProjects,
        pending_requests: pendingRequests,
        recent_activities: recentActivities,
        category_breakdown: Array.from(categorySummaryMap.values()),
      },
    })
  })

  return router
}
