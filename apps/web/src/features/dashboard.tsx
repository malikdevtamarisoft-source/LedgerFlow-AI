"use client";

import {
  ArrowDownLeft,
  ArrowRight,
  CircleAlert,
  Clock3,
  FileText,
  Plus,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useData } from "../components/providers";
import {
  Empty,
  ErrorBox,
  Heading,
  InvoiceStatus,
  Skeleton,
} from "../components/ui";
import { errorMessage } from "../lib/api";
import { currency, formatDate, initial, label } from "../lib/format";
import type { Aging, Summary, Trend } from "../lib/types";

const agingLabels = [
  "Not yet due",
  "1–30 days",
  "31–60 days",
  "61–90 days",
  "Over 90 days",
];
const agingColors = ["#4c6ee8", "#99aaf9", "#e8b96d", "#ec9065", "#d95b66"];
const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(
    new Date(month + "-01T00:00:00Z"),
  );
const axisAmount = (value: number) =>
  value === 0
    ? "€0"
    : value >= 1000
      ? "€" +
        (value / 1000).toLocaleString("en-IE", { maximumFractionDigits: 1 }) +
        "k"
      : "€" + value;
const tooltipAmount = (value: unknown) =>
  currency(typeof value === "number" ? value : String(value ?? "0"));

export function Dashboard() {
  const summary = useData<Summary>("/dashboard/summary");
  const trends = useData<Trend[]>("/dashboard/trends");
  const aging = useData<Aging[]>("/dashboard/receivables-aging");
  const [months, setMonths] = useState(6);
  const failure = summary.error || trends.error || aging.error;
  if (failure)
    return (
      <>
        <Heading title="Overview" />
        <ErrorBox
          message={errorMessage(failure)}
          retry={() => {
            void summary.refetch();
            void trends.refetch();
            void aging.refetch();
          }}
        />
      </>
    );
  if (!summary.data || !trends.data || !aging.data)
    return (
      <>
        <Heading title="Overview" />
        <Skeleton />
      </>
    );
  const metrics = summary.data;
  const cards = [
    {
      title: "Total invoiced",
      value: metrics.invoiced,
      icon: FileText,
      color: "blue",
      detail: metrics.issuedCount + " issued invoices",
    },
    {
      title: "Cash collected",
      value: metrics.collected,
      icon: Wallet,
      color: "green",
      detail: "Effective payments received",
    },
    {
      title: "Outstanding",
      value: metrics.outstanding,
      icon: Clock3,
      color: "amber",
      detail: "Unpaid invoice balances",
    },
    {
      title: "Overdue",
      value: metrics.overdue,
      icon: CircleAlert,
      color: "red",
      detail: metrics.overdueCount + " overdue invoices",
    },
  ];
  const buckets = aging.data.map((item, i) => ({
    ...item,
    chartAmount: Number(item.amount),
    name: agingLabels[i],
    color: agingColors[i],
  }));
  const distribution = [
    { label: "Paid", count: metrics.paidCount, color: "#25977b" },
    { label: "Partially paid", count: metrics.partialCount, color: "#d39540" },
    { label: "Unpaid", count: metrics.unpaidCount, color: "#5470e7" },
  ];
  return (
    <>
      <Heading
        title="Overview"
        subtitle="Track invoices, cash collections, and outstanding receivables."
      >
        <Link className="button primary" href="/invoices/new">
          <Plus size={18} /> New invoice
        </Link>
      </Heading>
      <div className="section-kicker">
        <span>Financial summary</span>
        <span>All time · EUR</span>
      </div>
      <div className="metrics-grid">
        {cards.map(({ title, value, icon: Icon, color, detail }) => (
          <article className="metric card" key={title}>
            <div className="metric-top">
              <span>{title}</span>
              <span className={"metric-icon " + color}>
                <Icon size={18} />
              </span>
            </div>
            <strong data-testid={"metric-" + color}>{currency(value)}</strong>
            <p>{detail}</p>
          </article>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="card chart-card">
          <div className="card-head">
            <div>
              <h2>Invoiced vs. collected</h2>
              <p>Monthly totals by issue and payment date</p>
            </div>
            <select
              aria-label="Trend period"
              value={months}
              onChange={(event) => setMonths(Number(event.target.value))}
            >
              <option value={6}>Last 6 months</option>
              <option value={3}>Last 3 months</option>
            </select>
          </div>
          <div className="chart-legend">
            <span>
              <i className="legend-blue" /> Invoiced
            </span>
            <span>
              <i className="legend-green" /> Collected
            </span>
          </div>
          <div
            className="bar-chart"
            role="img"
            aria-label="Monthly invoiced and collected amounts in euros"
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={trends.data.slice(-months).map((row) => ({
                  month: monthLabel(row.month),
                  Invoiced: Number(row.invoiced),
                  Collected: Number(row.collected),
                }))}
                margin={{ left: 1, top: 7, right: 5, bottom: 0 }}
                barGap={5}
                barCategoryGap="23%"
              >
                <CartesianGrid
                  vertical={false}
                  stroke="#e9edf5"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#606e85" }}
                  padding={{ left: 8, right: 6 }}
                  tickMargin={10}
                />
                <YAxis
                  tickFormatter={axisAmount}
                  width={51}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: "#606e85" }}
                />
                <Tooltip
                  formatter={tooltipAmount}
                  cursor={{ fill: "#f4f6fc" }}
                />
                <Bar
                  dataKey="Invoiced"
                  fill="#5573ea"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={34}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="Collected"
                  fill="#62bfa6"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={34}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="chart-data">
            <summary>View monthly data</summary>
            <table>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Invoiced</th>
                  <th>Collected</th>
                </tr>
              </thead>
              <tbody>
                {trends.data.slice(-months).map((row) => (
                  <tr key={row.month}>
                    <td>{row.month}</td>
                    <td>{currency(row.invoiced)}</td>
                    <td>{currency(row.collected)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
        <section className="card aging-card">
          <div className="card-head">
            <div>
              <h2>Receivables aging</h2>
              <p>Open balances by days past due</p>
            </div>
          </div>
          <div className="donut">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart>
                <Pie
                  data={
                    buckets.some((row) => row.chartAmount > 0)
                      ? buckets
                      : [
                          {
                            chartAmount: 1,
                            name: "No receivables",
                            color: "#e9edf5",
                          },
                        ]
                  }
                  dataKey="chartAmount"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={70}
                  paddingAngle={2}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {(buckets.some((row) => row.chartAmount > 0)
                    ? buckets
                    : [{ color: "#e9edf5" }]
                  ).map((item, i) => (
                    <Cell key={i} fill={item.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="donut-label">
              <strong>{currency(metrics.outstanding)}</strong>
              <span>Outstanding</span>
            </div>
          </div>
          <ul className="aging-legend">
            {buckets.map((row) => (
              <li key={row.bucket}>
                <span>
                  <i style={{ background: row.color }} />
                  {row.name}
                </span>
                <strong>{currency(row.amount)}</strong>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="dashboard-grid lower-grid">
        <section className="card table-card">
          <div className="card-head">
            <div>
              <h2>Recent invoices</h2>
              <p>Latest issued invoices</p>
            </div>
            <Link className="text-link" href="/invoices">
              View all <ArrowRight size={15} />
            </Link>
          </div>
          {!metrics.recentInvoices.length ? (
            <Empty title="No issued invoices" />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Customer</th>
                    <th>Status</th>
                    <th className="align-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.recentInvoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>
                        <Link
                          className="table-link"
                          href={"/invoices/" + invoice.id}
                        >
                          {invoice.number}
                        </Link>
                      </td>
                      <td>{invoice.customer?.companyName}</td>
                      <td>
                        <InvoiceStatus invoice={invoice} />
                      </td>
                      <td className="align-right numeric">
                        {currency(invoice.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card table-card">
          <div className="card-head">
            <div>
              <h2>Top outstanding balances</h2>
              <p>Customers with the most due</p>
            </div>
          </div>
          {!metrics.topCustomers.length ? (
            <Empty title="No outstanding balances" />
          ) : (
            <ul className="mini-list">
              {metrics.topCustomers.slice(0, 4).map((customer) => (
                <li key={customer.id}>
                  <span className="small-avatar">
                    {initial(customer.companyName)}
                  </span>
                  <Link href={"/customers/" + customer.id}>
                    {customer.companyName}
                  </Link>
                  <strong>{currency(customer.outstanding)}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <div className="dashboard-grid lower-grid">
        <section className="card table-card">
          <div className="card-head">
            <div>
              <h2>Recent payments</h2>
              <p>Latest entries in the payment ledger</p>
            </div>
            <Link className="text-link" href="/payments">
              View all <ArrowRight size={15} />
            </Link>
          </div>
          {!metrics.recentPayments.length ? (
            <Empty title="No payments recorded" />
          ) : (
            <ul className="mini-list">
              {metrics.recentPayments.map((payment) => (
                <li key={payment.id}>
                  <span className="small-avatar green">
                    <ArrowDownLeft size={16} />
                  </span>
                  <Link href={"/invoices/" + payment.invoiceId}>
                    {payment.invoice?.number}
                  </Link>
                  <span>
                    {formatDate(payment.paymentDate)} ·{" "}
                    {payment.reversal ? "Reversed" : label(payment.method)}
                  </span>
                  <strong>{currency(payment.amount)}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card table-card">
          <div className="card-head">
            <div>
              <h2>Invoice status</h2>
              <p>Payment status across issued invoices</p>
            </div>
          </div>
          <ul className="aging-legend status-legend">
            {distribution.map((item) => (
              <li key={item.label}>
                <span>
                  <i style={{ background: item.color }} />
                  {item.label}
                </span>
                <strong>{item.count}</strong>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <p className="page-footnote">
        Balances as of {formatDate(metrics.asOf)} · UTC business date
      </p>
    </>
  );
}
