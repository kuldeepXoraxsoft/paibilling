import { lazy } from "react";

// ─── Single source of truth for pages ────────────────────────────────────────
// App.jsx builds <Route>s from this list, the sidebar reads roles/labels from it
// and TopNavbar reads the title/description from it. Add a page ONCE, here.

export const ROLES = {
  ADMIN: "admin",
  SALES: "sales-manager",
  RATES: "rates-dept",
  NOC: "noc-dept",
  VIEW: "view-only",
};

const { ADMIN, SALES, RATES, NOC, VIEW } = ROLES;
export const ALL_ROLES = [ADMIN, SALES, RATES, NOC, VIEW];

export const APP_ROUTES = [
  {
    path: "/dashboard",
    title: "CDR Analytics Dashboard",
    navLabel: "Dashboard",
    description: "Real-time insights into CDRs, destinations and customers",
    roles: ALL_ROLES,
    Component: lazy(() => import("../pages/Dashboard")),
  },
  {
    path: "/accounts",
    title: "Accounts Management",
    navLabel: "Accounts",
    description: "Manage customers, vendors, resellers and agents",
    roles: [ADMIN, SALES, RATES, VIEW],
    Component: lazy(() => import("../pages/Accounts")),
  },
  {
    path: "/invoices",
    title: "Invoice Management",
    navLabel: "Customer Invoices",
    description: "Manage customer invoices, track payments, and generate reports",
    roles: [ADMIN, SALES, RATES, VIEW],
    Component: lazy(() => import("../pages/Invoices")),
  },
  {
    path: "/vendorinvoice",
    title: "Vendor Invoices",
    navLabel: "Vendor Invoices",
    description: "Manage and upload vendor usage invoices",
    roles: [ADMIN, SALES, RATES, VIEW],
    Component: lazy(() => import("../pages/Vendorinvoice")),
  },
  {
    path: "/soa",
    title: "Statement of Account",
    navLabel: "Account Statement",
    description: "Invoices and payments by account role",
    roles: [ADMIN, SALES, VIEW],
    Component: lazy(() => import("../pages/SOA")),
  },
  {
    path: "/rates",
    title: "Customer / Vendor Rates",
    navLabel: "Upload Rates",
    description: "Manage and upload account-specific rates per trunk",
    roles: [ADMIN, RATES, VIEW],
    Component: lazy(() => import("../pages/CustomerRates")),
  },
  {
    path: "/rates-history",
    title: "Rate Upload History",
    navLabel: "Rates History",
    description: "Audit trail of every rate sheet uploaded",
    roles: [ADMIN, RATES, VIEW],
    Component: lazy(() => import("../pages/RatesHistory")),
  },
  {
    path: "/payments",
    title: "Payment Records",
    navLabel: "Payments",
    description: "Manage and track inbound and outbound payments",
    roles: [ADMIN, SALES, RATES, VIEW],
    Component: lazy(() => import("../pages/Payments")),
  },
  {
    path: "/disputes",
    title: "Disputed Vendor Invoices",
    navLabel: "Disputes",
    description: "Vendor invoices marked as disputed or needing review",
    roles: [ADMIN, SALES, NOC, VIEW],
    Component: lazy(() => import("../pages/Disputes")),
  },
  {
    path: "/reports",
    title: "CDR Analytics Reports",
    navLabel: "Reports",
    description: "Generate detailed reports and insights from CDR data",
    roles: ALL_ROLES,
    Component: lazy(() => import("../pages/Reports")),
  },
  {
    path: "/account-exposure",
    title: "Account Exposure",
    navLabel: "Account Exposure",
    description: "Live AR/AP exposure per account",
    roles: [ADMIN, SALES, RATES],
    Component: lazy(() => import("../pages/AccountExposure")),
  },
  {
    path: "/adduser",
    title: "User Management",
    navLabel: "Users",
    description: "Manage system users and access permissions",
    roles: [ADMIN],
    Component: lazy(() => import("../pages/AddUser")),
  },
  {
    path: "/admin-cdr-download",
    title: "CDR Download",
    navLabel: "Download CDR",
    description: "Download CDR records within a selected time period",
    roles: [ADMIN],
    Component: lazy(() => import("../pages/AdminCDRDownload")),
  },
  {
    path: "/settings",
    title: "Settings",
    navLabel: "Settings",
    description: "Project-wide controls for retention, notifications and defaults",
    roles: [ADMIN],
    Component: lazy(() => import("../pages/Settings/Settings")),
  },
];

export const getRoute = (path) => APP_ROUTES.find((r) => r.path === path);

export const getRouteMeta = (pathname) =>
  APP_ROUTES.find((r) => pathname === r.path || pathname.startsWith(`${r.path}/`)) || null;
