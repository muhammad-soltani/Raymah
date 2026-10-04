import { and, asc, count, desc, eq, gte, inArray, lt, lte, sql } from 'drizzle-orm'
import type { DailyPoint, DashboardData, SalesReport } from '#shared/types/admin'
import type { OrderSummary } from '#shared/types/commerce'
import { addDaysIso, daysBetweenIso, tehranToday } from '#shared/utils/jalali'
import type { OrderStatus } from '#shared/utils/order-status'
import type { Permission } from '#shared/utils/permissions'
import { orderItems, orders, payments, products, productVariants, users } from '../db/schema'
import { useAppContext } from '../utils/context'
import { variantLabels } from './cart'
import { newContactCount } from './contact'
import { pendingReviewCount } from './review'

/** The store's business day is the Tehran calendar day. */
// A constant SQL literal (not a bind parameter) so GROUP BY sees identical expressions.
const TZ = sql.raw("'Asia/Tehran'")

/** [start, end) instants for an inclusive range of Tehran calendar days. */
function bounds(from: string, to: string) {
  return {
    start: sql`(${from}::date)::timestamp at time zone ${TZ}`,
    end: sql`(${addDaysIso(to, 1)}::date)::timestamp at time zone ${TZ}`,
  }
}

/** Revenue counts only verified-paid orders (refund_required is excluded), bucketed by payment time. */
const isPaid = eq(orders.paymentStatus, 'paid')

/** Products deleted since the sale have no id; keep them apart by their snapshot name. */
const bestSellerKey = sql`coalesce(${orderItems.productId}::text, ${orderItems.productName})`

export async function salesReport(from: string, to: string): Promise<SalesReport> {
  const { db } = useAppContext()
  const { start, end } = bounds(from, to)
  const paidInRange = and(isPaid, gte(orders.paidAt, start), lt(orders.paidAt, end))
  const createdInRange = and(gte(orders.createdAt, start), lt(orders.createdAt, end))
  const day = sql<string>`to_char((${orders.paidAt} at time zone ${TZ})::date, 'YYYY-MM-DD')`

  const [dailyRows, [totals], [items], statusRows, best, [newUsers]] = await Promise.all([
    db.select({ date: day, revenue: sql<number>`sum(${orders.total})::bigint`, orders: count() })
      .from(orders).where(paidInRange).groupBy(day),
    db.select({ revenue: sql<number>`coalesce(sum(${orders.total}), 0)::bigint`, n: count() }).from(orders).where(paidInRange),
    db.select({ quantity: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int` })
      .from(orderItems).innerJoin(orders, eq(orderItems.orderId, orders.id)).where(paidInRange),
    db.select({ status: orders.status, n: count() }).from(orders).where(createdInRange).groupBy(orders.status),
    db.select({
      productId: sql<string | null>`(array_agg(${orderItems.productId}))[1]`,
      name: sql<string>`max(${orderItems.productName})`,
      slug: sql<string | null>`max(${orderItems.productSlug})`,
      quantity: sql<number>`sum(${orderItems.quantity})::int`,
      revenue: sql<number>`sum(${orderItems.lineTotal})::bigint`,
    }).from(orderItems).innerJoin(orders, eq(orderItems.orderId, orders.id)).where(paidInRange)
      .groupBy(bestSellerKey).orderBy(desc(sql`sum(${orderItems.quantity})`), desc(sql`sum(${orderItems.lineTotal})`)).limit(10),
    db.select({ n: count() }).from(users).where(and(gte(users.createdAt, start), lt(users.createdAt, end))),
  ])

  // Every day in the range, including days without sales.
  const byDay = new Map(dailyRows.map(r => [r.date, r]))
  const daily: DailyPoint[] = []
  for (let i = 0; i <= daysBetweenIso(from, to); i++) {
    const date = addDaysIso(from, i)
    const row = byDay.get(date)
    daily.push({ date, revenue: Number(row?.revenue ?? 0), orders: row?.orders ?? 0 })
  }

  const statusCount = (s: OrderStatus) => statusRows.find(r => r.status === s)?.n ?? 0
  const revenue = Number(totals?.revenue ?? 0)
  const paidOrders = totals?.n ?? 0
  return {
    range: { from, to },
    summary: {
      revenue,
      paidOrders,
      averageOrderValue: paidOrders ? Math.round(revenue / paidOrders) : 0,
      itemsSold: items?.quantity ?? 0,
      ordersCreated: statusRows.reduce((s, r) => s + r.n, 0),
      completed: statusCount('completed'),
      cancelled: statusCount('cancelled'),
      failed: statusCount('failed'),
      newUsers: newUsers?.n ?? 0,
    },
    daily,
    bestSellers: best.map(b => ({ ...b, revenue: Number(b.revenue) })),
    statusBreakdown: statusRows.map(r => ({ status: r.status, count: r.n })).sort((a, b) => b.count - a.count),
  }
}

export const LOW_STOCK_THRESHOLD = 3

/** Dashboard sections, each included only if the viewer has the matching permission. */
export async function dashboard(permissions: Permission[]): Promise<DashboardData> {
  const { db } = useAppContext()
  const can = (p: Permission) => permissions.includes(p)
  const today = tehranToday()

  const [usersTotal, productsTotal, ordersTotal, revenueTotal, report, statusCounts, recentOrders, recentUsers, lowStock, pendingReviews, newMessages] = await Promise.all([
    db.select({ n: count() }).from(users).then(r => r[0]?.n ?? 0),
    db.select({ n: count() }).from(products).where(eq(products.status, 'published')).then(r => r[0]?.n ?? 0),
    can('order.view') ? db.select({ n: count() }).from(orders).then(r => r[0]?.n ?? 0) : null,
    can('report.view') ? db.select({ v: sql<number>`coalesce(sum(${orders.total}), 0)::bigint` }).from(orders).where(isPaid).then(r => Number(r[0]?.v ?? 0)) : null,
    can('report.view') ? salesReport(addDaysIso(today, -29), today) : null,
    can('order.view') ? db.select({ status: orders.status, n: count() }).from(orders).groupBy(orders.status) : null,
    can('order.view') ? db.select().from(orders).orderBy(desc(orders.createdAt)).limit(6) : null,
    can('user.view') ? db.select().from(users).orderBy(desc(users.createdAt)).limit(5) : null,
    can('product.manage')
      ? db.select({ variantId: productVariants.id, productId: products.id, productName: products.name, stock: productVariants.stock })
          .from(productVariants).innerJoin(products, eq(productVariants.productId, products.id))
          .where(and(eq(productVariants.isActive, true), eq(products.status, 'published'), lte(productVariants.stock, LOW_STOCK_THRESHOLD)))
          .orderBy(asc(productVariants.stock), asc(products.name)).limit(8)
      : null,
    can('review.moderate') ? pendingReviewCount() : null,
    can('contact.manage') ? newContactCount() : null,
  ])

  const labels = lowStock ? await variantLabels(db, lowStock.map(l => l.variantId)) : new Map<string, string>()
  const itemCounts = recentOrders?.length
    ? await db.select({ orderId: orderItems.orderId, n: sql<number>`sum(${orderItems.quantity})::int`, img: sql<string | null>`max(${orderItems.imageUrl})` })
        .from(orderItems).where(inArray(orderItems.orderId, recentOrders.map(o => o.id))).groupBy(orderItems.orderId)
    : []
  const inReview = new Set(recentOrders?.length
    ? (await db.select({ orderId: payments.orderId }).from(payments)
        .where(and(inArray(payments.orderId, recentOrders.map(o => o.id)), eq(payments.status, 'review')))).map(p => p.orderId)
    : [])

  const todayPoint = report?.daily.at(-1)
  return {
    totals: { users: usersTotal, products: productsTotal, orders: ordersTotal, revenue: revenueTotal },
    today: todayPoint ? { revenue: todayPoint.revenue, orders: todayPoint.orders } : null,
    last30: report?.daily ?? null,
    statusCounts: statusCounts?.map(s => ({ status: s.status, count: s.n })).sort((a, b) => b.count - a.count) ?? null,
    recentOrders: recentOrders?.map(o => ({
      id: o.id, number: o.number, status: o.status, paymentStatus: o.paymentStatus, total: o.total,
      paymentMethod: o.paymentMethod as OrderSummary['paymentMethod'], awaitingReview: inReview.has(o.id),
      itemCount: itemCounts.find(i => i.orderId === o.id)?.n ?? 0,
      createdAt: o.createdAt.toISOString(),
      firstImageUrl: itemCounts.find(i => i.orderId === o.id)?.img ?? null,
      customerName: o.customerName,
    })) ?? null,
    recentUsers: recentUsers?.map(u => ({
      id: u.id, phone: u.phone, createdAt: u.createdAt.toISOString(),
      name: [u.firstName, u.lastName].filter(Boolean).join(' ') || 'بدون نام',
    })) ?? null,
    lowStock: lowStock?.map(l => ({ ...l, variantLabel: labels.get(l.variantId) ?? null })) ?? null,
    pendingReviews,
    newMessages,
  }
}
