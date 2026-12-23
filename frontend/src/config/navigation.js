import {
  FiHome,
  FiUsers,
  FiUser,
  FiFileText,
  FiSettings,
  FiDollarSign,
  FiCreditCard,
  FiFile,
  FiAlertTriangle,
  FiDownload,
  FiTrendingUp,
  FiClock,
} from "react-icons/fi";
import { canAccess } from "../utils/roles";
import { getRoute } from "./routes";


// Sidebar structure only. Labels and roles come from config/routes.jsx,
// so a link can never be visible to a role that the route would reject.
const NAV_STRUCTURE = [
  { path: "/dashboard", icon: FiHome },
  { path: "/accounts", icon: FiUsers },
  {
    label: "Billing",
    icon: FiDollarSign,
    children: [
      { path: "/invoices", icon: FiFileText },
      { path: "/vendorinvoice", icon: FiFile },
      { path: "/soa", icon: FiDollarSign },
    ],
  },
  {
    label: "Rates",
    icon: FiTrendingUp,
    children: [
      { path: "/rates", icon: FiUsers },
      { path: "/rates-history", icon: FiClock },
    ],
  },
  { path: "/payments", icon: FiCreditCard },
  { path: "/disputes", icon: FiAlertTriangle },
  { path: "/reports", icon: FiFileText },
  { path: "/account-exposure", icon: FiUser },
  { path: "/adduser", icon: FiUsers },
  { path: "/admin-cdr-download", icon: FiDownload },
  { path: "/settings", icon: FiSettings },
];

const resolveLeaf = (item, role) => {
  const route = getRoute(item.path);
  if (!route || !canAccess(role, route.roles)) return null;
  return { path: item.path, icon: item.icon, label: item.label || route.navLabel };
};

/** Nav items visible to `role`: [{ path, label, icon } | { label, icon, isDropdown, subItems }] */
export function buildNav(role) {
  return NAV_STRUCTURE.map((item) => {
    if (!item.children) return resolveLeaf(item, role);
    const subItems = item.children.map((c) => resolveLeaf(c, role)).filter(Boolean);
    return subItems.length
      ? { label: item.label, icon: item.icon, isDropdown: true, subItems }
      : null;
  }).filter(Boolean);
}
