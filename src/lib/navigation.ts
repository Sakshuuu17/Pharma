export interface NavItem {
  label: string;
  href: string;
  description?: string;
}

export const adminNavSections: { title: string; items: NavItem[] }[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", href: "/admin/dashboard" },
    ],
  },
  {
    title: "Storefront & Compliance",
    items: [
      { label: "Pharmacy Profile", href: "/admin/profile" },
      { label: "Licence Details", href: "/admin/licence" },
      { label: "Pharmacists", href: "/admin/pharmacists" },
    ],
  },
  {
    title: "Inventory & Disclosure",
    items: [
      { label: "Medicines", href: "/admin/medicines" },
      { label: "Stock Updates", href: "/admin/stock-updates" },
      { label: "QR Code", href: "/admin/qr" },
    ],
  },
  {
    title: "System",
    items: [
      { label: "Settings", href: "/admin/settings" },
    ],
  },
];

export const marketingNavItems: NavItem[] = [
  { label: "Architecture", href: "/#architecture" },
  { label: "Disclosure Model", href: "/#disclosure-model" },
  { label: "Sample Storefront", href: "/sample-pharmacy" },
  { label: "Admin Console", href: "/admin" },
];
