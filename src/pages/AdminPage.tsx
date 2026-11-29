import {
  FormEvent,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  Link,
  useLocation,
} from 'react-router-dom';

import {
  LayoutDashboard,
  Package,
  FolderTree,
  ShoppingBag,
  Users,
  MessageCircle,
  Mail,
  Star,
  Tag,
  ImageIcon,
  Boxes,
  BarChart3,
  Settings,
  Menu,
  X,
  Plus,
  Trash2,
  Edit,
  Save,
  Loader2,
  Search,
  Upload,
  Eye,
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertCircle,
  Copy,
  Bookmark,
  ChevronDown,
  Activity,
  SlidersHorizontal,
  ShieldCheck,
} from 'lucide-react';

import { supabase } from '../lib/supabase';
import AdminLogin from './AdminLogin';
import HomepageEditorialReviewsView from './HomepageEditorialReviewsView';
import HairPackLandingSettingsView from './HairPackLandingSettingsView';
import ModeratorView from './ModeratorView';
import { ChatAdminView } from '../components/LiveChat';
import AdminIntegrationCenter from '../components/AdminIntegrationCenter';
import AdminSettingsCenter from '../components/AdminSettingsCenter';
import OrderManagementIntegrationCenter from '../components/OrderManagementIntegrationCenter';
import AdminAnalyticsView from '../components/AdminAnalyticsView';
import AdminAIGuardianView from '../components/AdminAIGuardianView';
import { formatPrice } from '../lib/format';
import { getSettings, updateSettings, getDeliveryCharge } from '../lib/settings';
import { getDistricts, getThanas, DHAKA_CITY_THANAS } from '../lib/bangladeshLocations';

/* =========================================================
   TYPES
========================================================= */

type Tab =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'orders'
  | 'customers'
  | 'contact-messages'
  | 'chat'
  | 'quick-responses'
  | 'reviews'
  | 'homepage-reviews'
  | 'hairpack-landing'
  | 'coupons'
  | 'banners'
  | 'inventory'
  | 'reports'
  | 'analytics'
  | 'visitor-activity'
  | 'ai-guardian'
  | 'settings'
  | 'settings-general'
  | 'settings-store'
  | 'settings-homepage'
  | 'settings-products'
  | 'settings-checkout'
  | 'settings-shipping'
  | 'settings-payments'
  | 'settings-customers'
  | 'settings-notifications'
  | 'settings-social'
  | 'settings-marketing'
  | 'settings-seo'
  | 'settings-security'
  | 'settings-integrations'
  | 'settings-order-management'
  | 'combo'
  | 'moderators';

type Product = any;
type Category = any;
type Order = any;
type OrderItem = any;
type FailedCheckout = { session_id: string; customer_name?: string | null; mobile?: string | null; email?: string | null; district?: string | null; area?: string | null; address?: string | null; cart_items?: any; created_at?: string; last_seen_at?: string; };
type Review = any;
type Banner = any;

const ORDER_STATUSES = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
  'Returned',
];

/* =========================================================
   HELPERS
========================================================= */

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function money(value: any) {
  return formatPrice(Number(value || 0));
}

function dateTime(value: any) {
  if (!value) return '-';

  return new Date(value).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function dateOnly(value: any) {
  if (!value) return '-';

  return new Date(value).toLocaleDateString('en-US', {
    dateStyle: 'medium',
  });
}

function normalizePhone(value: any) {
  return String(value || '')
    .replace(/\D/g, '')
    .replace(/^88/, '');
}

function displayOrderNumber(order: Order) {
  const raw = String(order.order_number || order.id?.slice(0, 8) || '');
  return raw.replace(/^HBC/i, 'GRC');
}

function buildOrderCopyText(order: Order, orderItems: OrderItem[]) {
  const address = [order.district, order.area, order.address].filter(Boolean).join(', ');
  const itemsText = orderItems.length
    ? orderItems.map((item) => {
        const lineTotal = Number(item.price || 0) * Number(item.quantity || 0);
        return '• ' + (item.product_name || 'Product') + ' — ' + item.quantity + ' × ' + money(item.price) + ' = ' + money(lineTotal);
      }).join('\n')
    : '• No items found';
  return [
    '🧾 ORDER DETAILS',
    '━━━━━━━━━━━━━━━━━━━━',
    'Order ID: ' + displayOrderNumber(order),
    'Date: ' + dateTime(order.created_at),
    '',
    '👤 CUSTOMER',
    'Name: ' + (order.customer_name || '—'),
    'Phone: ' + (order.mobile || order.customer_phone || '—'),
    '',
    'Address: ' + (address || '—'),
    order.order_note || order.note ? 'Note: ' + (order.order_note || order.note) : '',
    '',
    '🛍️ ITEMS',
    itemsText,
    '',
    '💳 PAYMENT',
    'Method: ' + (order.payment_method || 'COD'),
    'Delivery: ' + (Number(order.delivery_charge || 0) === 0 ? 'FREE' : money(order.delivery_charge)),
    'Advance Paid: ' + money(order.advance_payment),
    'Due: ' + money(Math.max(0, Number(order.grand_total ?? order.total ?? 0) - Number(order.advance_payment || 0))),
    'Total: ' + money(order.grand_total ?? order.total),
    '━━━━━━━━━━━━━━━━━━━━',
    'Homemade Beauty Care',
  ].filter(Boolean).join('\n');
}

function customerKey(order: Order) {
  const mobile = normalizePhone(
    order.mobile || order.customer_phone
  );

  if (mobile) {
    return `mobile:${mobile}`;
  }

  const email = String(order.email || '')
    .trim()
    .toLowerCase();

  if (email) {
    return `email:${email}`;
  }

  return `order:${order.id}`;
}

function sanitizeFileName(value: string) {
  return (
    value
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9-_]/g, '-')
      .slice(0, 60) || 'image'
  );
}

async function uploadImage(
  file: File,
  folder: 'products' | 'categories' | 'banners'
) {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image size must be 5MB or less.');
  }

  const extension =
    file.name.split('.').pop()?.toLowerCase() || 'jpg';

  const safeBase = sanitizeFileName(file.name);

  const path = `${folder}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}-${safeBase}.${extension}`;

  const { error } = await supabase.storage
    .from('product-images')
    .upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type,
    });

  if (error) throw error;

  return supabase.storage
    .from('product-images')
    .getPublicUrl(path).data.publicUrl;
}

/* =========================================================
   MAIN ADMIN PAGE
========================================================= */

export default function AdminPage() {
  const location = useLocation();

  const [session, setSession] = useState<any>(null);
  const [staffAccess, setStaffAccess] = useState<any>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [mobileMenu, setMobileMenu] = useState(false);

  const getTabFromPath = (): Tab => {
    const value =
      new URLSearchParams(location.search).get('tab') ||
      'dashboard';

    const valid: Tab[] = [
      'dashboard',
      'products',
      'categories',
      'orders',
      'customers',
      'contact-messages',
      'chat',
      'quick-responses',
      'reviews',
      'homepage-reviews',
      'hairpack-landing',
      'coupons',
      'banners',
      'inventory',
      'reports',
      'analytics',
      'visitor-activity',
      'ai-guardian',
      'settings',
      'settings-general',
      'settings-store',
      'settings-homepage',
      'settings-products',
      'settings-checkout',
      'settings-shipping',
      'settings-payments',
      'settings-customers',
      'settings-notifications',
      'settings-social',
      'settings-marketing',
      'settings-seo',
      'settings-security',
      'settings-integrations',
      'settings-order-management',
      'combo',
    ];

    return valid.includes(value as Tab)
      ? (value as Tab)
      : 'dashboard';
  };

  const [activeTab, setActiveTab] =
    useState<Tab>(getTabFromPath());

  useEffect(() => {
    setActiveTab(getTabFromPath());
  }, [location.search]);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;

      setSession(data.session);
      if (data.session) {
        supabase.rpc('get_staff_access').then(({ data: access }) => setStaffAccess(access));
      }
      setCheckingAuth(false);
    });

    const {
      data: listener,
    } = supabase.auth.onAuthStateChange(
      (_event, currentSession) => {
        if (!mounted) return;

        setSession(currentSession);
        if (currentSession) {
          supabase.rpc('get_staff_access').then(({ data: access }) => setStaffAccess(access));
        } else {
          setStaffAccess(null);
        }
        setCheckingAuth(false);
      }
    );

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const navigateTab = (tab: Tab) => {
    setActiveTab(tab);
    setMobileMenu(false);

    const params = new URLSearchParams();
    params.set('tab', tab);

    window.history.replaceState(
      {},
      '',
      `${location.pathname}?${params.toString()}`
    );
  };

  const logout = async () => {
    await supabase.auth.signOut();
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
      </div>
    );
  }

  if (!session || !staffAccess || !staffAccess.is_active || staffAccess.role === 'none') {
    return <AdminLogin />;
  }

  const navItems = [
    { id: 'dashboard' as Tab, label: 'Dashboard', icon: LayoutDashboard },
    { id: 'products' as Tab, label: 'Products', icon: Package },
    { id: 'categories' as Tab, label: 'Categories', icon: FolderTree },
    { id: 'orders' as Tab, label: 'Orders', icon: ShoppingBag },
    { id: 'customers' as Tab, label: 'Customers', icon: Users },
    { id: 'contact-messages' as Tab, label: 'Contact Messages', icon: Mail },
    { id: 'chat' as Tab, label: 'Live Chat', icon: MessageCircle },
    { id: 'quick-responses' as Tab, label: 'Quick Responses', icon: MessageCircle },
    { id: 'reviews' as Tab, label: 'Customer Reviews', icon: Star },
    { id: 'homepage-reviews' as Tab, label: 'Homepage Reviews', icon: ImageIcon },
    { id: 'hairpack-landing' as Tab, label: 'Hair Pack Landing Page', icon: SlidersHorizontal },
    { id: 'coupons' as Tab, label: 'Coupons', icon: Tag },
    { id: 'banners' as Tab, label: 'Banners', icon: ImageIcon },
    { id: 'inventory' as Tab, label: 'Inventory', icon: Package },
    { id: 'reports' as Tab, label: 'Reports', icon: BarChart3 },
    { id: 'analytics' as Tab, label: 'Website Analytics', icon: Activity },
    { id: 'ai-guardian' as Tab, label: 'AI Website Guardian', icon: ShieldCheck },
    { id: 'settings' as Tab, label: 'Settings', icon: Settings },
    { id: 'combo' as Tab, label: 'Homepage Combo Offer', icon: Bookmark },
    { id: 'moderators' as Tab, label: 'Moderators', icon: Users },
  ];
  const settingsNavItems = [
    { id: 'settings-general' as Tab, label: 'General Settings' },
    { id: 'settings-store' as Tab, label: 'Store Settings' },
    { id: 'settings-homepage' as Tab, label: 'Homepage Settings' },
    { id: 'settings-products' as Tab, label: 'Product Settings' },
    { id: 'settings-checkout' as Tab, label: 'Checkout Settings' },
    { id: 'settings-shipping' as Tab, label: 'Shipping Settings' },
    { id: 'settings-payments' as Tab, label: 'Payment Settings' },
    { id: 'settings-customers' as Tab, label: 'Customer Settings' },
    { id: 'settings-notifications' as Tab, label: 'Notifications' },
    { id: 'settings-social' as Tab, label: 'Social Media' },
    { id: 'settings-marketing' as Tab, label: 'Marketing & Analytics' },
    { id: 'settings-seo' as Tab, label: 'SEO Settings' },
    { id: 'settings-security' as Tab, label: 'Security Settings' },
    { id: 'settings-integrations' as Tab, label: 'Courier & Integrations' },
    { id: 'settings-order-management' as Tab, label: 'Order Management API' },
  ];

  const isAdmin = staffAccess?.role === 'admin';
  const visibleNavItems = navItems.filter((item) => item.id === 'moderators' || item.id === 'ai-guardian' ? isAdmin : isAdmin || staffAccess?.permissions?.[item.id] === true);

  return (
    <div className={`bg-gray-50 ${activeTab === "chat" ? "h-screen overflow-hidden" : "min-h-screen"}`}>
      <div className={`${activeTab === "chat" ? "h-full" : "min-h-screen"} flex`} >
        {/* SIDEBAR */}
        <aside
          className={`fixed z-50 inset-y-0 left-0 w-64 bg-white border-r border-gray-200 transform transition-transform duration-200 ${
            mobileMenu
              ? 'translate-x-0'
              : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <div className="h-full flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b">
              <Link
                to="/"
                className="font-bold text-lg text-gray-900"
              >
                Homemade Beauty Care
              </Link>

              <button
                onClick={() => setMobileMenu(false)}
                className="lg:hidden"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isSettingsItem = item.id === 'settings';
                const active = isSettingsItem
                  ? activeTab === 'settings' || activeTab.startsWith('settings-')
                  : activeTab === item.id;

                return (
                  <div key={item.id}>
                    <button
                      onClick={() => {
                        if (isSettingsItem) {
                          navigateTab(activeTab.startsWith('settings-') ? 'settings' : 'settings-general');
                        } else {
                          navigateTab(item.id);
                        }
                        setMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-left transition ${
                        active ? 'bg-primary text-white' : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="flex-1">{item.label}</span>
                      {isSettingsItem && <ChevronDown className={`w-4 h-4 transition-transform ${active ? 'rotate-180' : ''}`} />}
                    </button>
                    {isSettingsItem && active && (
                      <div className="mt-1 ml-4 pl-3 border-l border-gray-200 space-y-1">
                        {settingsNavItems.filter((setting) => isAdmin || staffAccess?.permissions?.settings === true).map((setting) => (
                          <button
                            key={setting.id}
                            onClick={() => {
                              navigateTab(setting.id);
                              setMobileMenu(false);
                            }}
                            className={`w-full rounded-lg px-3 py-2 text-left text-xs sm:text-sm transition ${
                              activeTab === setting.id ? 'bg-primary/10 text-primary font-semibold' : 'text-gray-600 hover:bg-gray-100'
                            }`}
                          >
                            {setting.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>

            <div className="p-4 border-t">
              <div className="text-xs text-gray-500 mb-2 truncate">
                {session.user?.email || 'Admin'}
              </div>

              <button
                onClick={logout}
                className="w-full px-3 py-2 rounded-lg border text-sm hover:bg-gray-50"
              >
                Logout
              </button>
            </div>
          </div>
        </aside>

        {mobileMenu && (
          <div
            className="fixed inset-0 z-40 bg-black/30 lg:hidden"
            onClick={() => setMobileMenu(false)}
          />
        )}

        {/* MAIN */}
        <main className={`flex-1 min-w-0 lg:ml-64 ${activeTab === "chat" ? "h-full overflow-hidden flex flex-col overscroll-none" : ""}`}>
          <header className="h-16 shrink-0 bg-white border-b flex items-center px-4 lg:px-6 sticky top-0 z-30">
            <button
              onClick={() => setMobileMenu(true)}
              className="lg:hidden mr-3"
            >
              <Menu className="w-6 h-6" />
            </button>

            <div className="font-semibold text-gray-800">
              Admin Panel
            </div>
          </header>

          <div className={activeTab === "chat" ? "flex-1 min-h-0 overflow-hidden p-0" : "p-4 lg:p-6"}>
            {activeTab === 'moderators' && isAdmin && (
              <ModeratorView />
            )}

            {activeTab === 'dashboard' && (
              <DashboardView />
            )}

            {activeTab === 'products' && (
              <ProductsView />
            )}

            {activeTab === 'categories' && (
              <CategoriesView />
            )}

            {activeTab === 'orders' && (
              <OrdersView isAdmin={isAdmin} />
            )}

            {activeTab === 'customers' && (
              <CustomersView />
            )}

            {activeTab === 'contact-messages' && (
              <ContactMessagesView />
            )}

            {activeTab === 'chat' && (
              <ChatAdminView />
            )}

            {activeTab === 'quick-responses' && (
              <QuickResponsesView />
            )}

            {activeTab === 'reviews' && (
              <ReviewsView />
            )}

            {activeTab === 'homepage-reviews' && (
              <HomepageEditorialReviewsView />
            )}

            {activeTab === 'hairpack-landing' && (
              <HairPackLandingSettingsView />
            )}

            {activeTab === 'coupons' && (
  <CouponsView />
)}

            {activeTab === 'banners' && (
              <BannersView />
            )}

            {activeTab === 'inventory' && (
              <InventoryView />
            )}

            {activeTab === 'reports' && (
              <ReportsView />
            )}

            {activeTab === 'analytics' && isAdmin && (
              <AdminAnalyticsView />
            )}

            {activeTab === 'visitor-activity' && isAdmin && (
              <AdminAnalyticsView journeyOnly />
            )}

            {activeTab === 'ai-guardian' && isAdmin && (
              <AdminAIGuardianView />
            )}

            {activeTab === 'combo' && (
              <HomepageComboSettingsView />
            )}

            {activeTab === 'settings' && (
              <AdminSettingsCenter initialSection="general" standalone />
            )}
            {activeTab === 'settings-general' && <AdminSettingsCenter initialSection="general" standalone />}
            {activeTab === 'settings-store' && <AdminSettingsCenter initialSection="store" standalone />}
            {activeTab === 'settings-homepage' && <AdminSettingsCenter initialSection="homepage" standalone />}
            {activeTab === 'settings-products' && <AdminSettingsCenter initialSection="products" standalone />}
            {activeTab === 'settings-checkout' && <AdminSettingsCenter initialSection="checkout" standalone />}
            {activeTab === 'settings-shipping' && <AdminSettingsCenter initialSection="shipping" standalone />}
            {activeTab === 'settings-payments' && <AdminSettingsCenter initialSection="payments" standalone />}
            {activeTab === 'settings-customers' && <AdminSettingsCenter initialSection="customers" standalone />}
            {activeTab === 'settings-notifications' && <AdminSettingsCenter initialSection="notifications" standalone />}
            {activeTab === 'settings-social' && <AdminSettingsCenter initialSection="social" standalone />}
            {activeTab === 'settings-marketing' && <AdminSettingsCenter initialSection="marketing" standalone />}
            {activeTab === 'settings-seo' && <AdminSettingsCenter initialSection="seo" standalone />}
            {activeTab === 'settings-security' && <AdminSettingsCenter initialSection="security" standalone />}
            {activeTab === 'settings-integrations' && <AdminIntegrationCenter />}
            {activeTab === 'settings-order-management' && <OrderManagementIntegrationCenter />}
          </div>
        </main>
      </div>
    </div>
  );
}

/* =========================================================
   COMMON UI
========================================================= */

function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          {title}
        </h1>

        {description && (
          <p className="text-sm text-gray-500 mt-1">
            {description}
          </p>
        )}
      </div>

      {action}
    </div>
  );
}

function ErrorBox({
  error,
  retry,
}: {
  error: string;
  retry?: () => void;
}) {
  if (!error) return null;

  return (
    <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4" />
        <span>{error}</span>
      </div>

      {retry && (
        <button
          onClick={retry}
          className="underline"
        >
          Retry
        </button>
      )}
    </div>
  );
}

function LoadingBox() {
  return (
    <div className="min-h-[300px] flex items-center justify-center">
      <Loader2 className="w-7 h-7 animate-spin text-primary" />
    </div>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
}: {
  title: string;
  value: React.ReactNode;
  icon: any;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm text-gray-500">
            {title}
          </div>

          <div className="text-2xl font-bold mt-1">
            {value}
          </div>
        </div>

        <div className="w-11 h-11 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}

function EmptyState({ text, title, description }: { text?: string; title?: string; description?: string }) {
  return (
    <div className="p-10 text-center text-sm text-gray-500">
      {title && <p className="font-semibold text-gray-700">{title}</p>}
      {(description || text) && <p className={title ? "mt-1" : ""}>{description || text}</p>}
    </div>
  );
}

/* =========================================================
   DASHBOARD
========================================================= */

function DashboardView() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<OrderItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');

    try {
      const [
        { data: ordersData, error: ordersError },
        { data: productsData, error: productsError },
        { data: itemsData, error: itemsError },
      ] = await Promise.all([
        supabase
          .from('orders')
          .select('*')
          .order('created_at', {
            ascending: false,
          }),

        supabase
          .from('products')
          .select('*'),

        supabase
          .from('order_items')
          .select('*'),
      ]);

      if (ordersError) throw ordersError;
      if (productsError) throw productsError;
      if (itemsError) throw itemsError;

      setOrders(ordersData || []);
      setProducts(productsData || []);
      setItems(itemsData || []);
    } catch (err: any) {
      setError(
        err.message || 'Dashboard load failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filteredOrders = useMemo(() => {
    const start = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
    const end = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : null;
    return orders.filter((order) => {
      const timestamp = new Date(order.created_at).getTime();
      return (start === null || timestamp >= start) && (end === null || timestamp <= end);
    });
  }, [orders, startDate, endDate]);

  const delivered = useMemo(
    () =>
      filteredOrders.filter(
        (order) => order.status === 'Delivered'
      ),
    [filteredOrders]
  );

  const realizedRevenue = useMemo(
    () =>
      delivered.reduce(
        (sum, order) =>
          sum +
          Number(
            order.grand_total ?? order.total ?? 0
          ),
        0
      ),
    [delivered]
  );

  const pendingOrders = useMemo(
    () => orders.filter((order) => ['Pending', 'Order Placed', 'Confirmed', 'Processing'].includes(String(order.status || ''))),
    [filteredOrders]
  );

  const customers = useMemo(() => {
    const set = new Set<string>();

    orders
      .filter((order) => order.status !== 'Cancelled')
      .forEach((order) => {
        set.add(customerKey(order));
      });

    return set.size;
  }, [orders]);

  const cancelledOrders = useMemo(
    () => filteredOrders.filter((order) => order.status === 'Cancelled'),
    [filteredOrders]
  );

  const awaitingShipment = useMemo(
    () => filteredOrders.filter((order) => ['Confirmed', 'Processing'].includes(String(order.status || ''))),
    [filteredOrders]
  );

  const deliveredRate = useMemo(
    () => filteredOrders.length ? Math.round((delivered.length / filteredOrders.length) * 100) : 0,
    [delivered, filteredOrders]
  );

  const averageDeliveredOrder = useMemo(
    () => delivered.length ? realizedRevenue / delivered.length : 0,
    [delivered, realizedRevenue]
  );

  const lowStockProducts = useMemo(
    () => products
      .filter((product) => product.is_active !== false && Number(product.stock ?? product.quantity ?? 0) <= 5)
      .sort((a, b) => Number(a.stock ?? a.quantity ?? 0) - Number(b.stock ?? b.quantity ?? 0))
      .slice(0, 6),
    [products]
  );

  const monthlySales = useMemo(() => {
    const result: {
      label: string;
      value: number;
    }[] = [];

    const now = new Date();

    for (let i = 5; i >= 0; i--) {
      const d = new Date(
        now.getFullYear(),
        now.getMonth() - i,
        1
      );

      const value = delivered
        .filter((order) => {
          const date = new Date(order.created_at);

          return (
            date.getFullYear() ===
              d.getFullYear() &&
            date.getMonth() === d.getMonth()
          );
        })
        .reduce(
          (sum, order) =>
            sum +
            Number(
              order.grand_total ?? order.total ?? 0
            ),
          0
        );

      result.push({
        label: d.toLocaleDateString('en-US', {
          month: 'short',
        }),
        value,
      });
    }

    return result;
  }, [delivered]);

  const topProducts = useMemo(() => {
    const deliveredIds = new Set(
      delivered.map((order) => order.id)
    );

    const map = new Map<
      string,
      {
        name: string;
        quantity: number;
      }
    >();

    items.forEach((item) => {
      if (!deliveredIds.has(item.order_id)) {
        return;
      }

      const key =
        item.product_id || item.product_name;

      const existing = map.get(key);

      if (existing) {
        existing.quantity +=
          Number(item.quantity || 0);
      } else {
        map.set(key, {
          name: item.product_name || 'Product',
          quantity: Number(item.quantity || 0),
        });
      }
    });

    return Array.from(map.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);
  }, [delivered, items]);

  if (loading) return <LoadingBox />;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Store overview"
        action={
          <button
            onClick={load}
            className="px-4 py-2 rounded-lg border bg-white flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        }
      />

      <ErrorBox error={error} retry={load} />

      <section className="bg-white rounded-xl border p-4 mb-5">
        <div className="flex items-center gap-2 mb-3">
          <span className="font-semibold text-gray-800">Filter by order date</span>
          <span className="text-xs text-gray-500">Choose a date range or leave blank for all dates</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_auto_auto] gap-3 items-end">
          <label className="text-sm text-gray-600">
            From date
            <input type="date" value={startDate} max={endDate || undefined} onChange={(e) => setStartDate(e.target.value)} className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-800" />
          </label>
          <label className="text-sm text-gray-600">
            To date
            <input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-800" />
          </label>
          <button onClick={() => { const today = new Date(); const iso = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`; setStartDate(iso); setEndDate(iso); }} className="px-4 py-2 rounded-lg border bg-white hover:bg-gray-50 text-sm">Today</button>
          <button onClick={() => { setStartDate(''); setEndDate(''); }} className="px-4 py-2 rounded-lg bg-primary text-white hover:opacity-90 text-sm">Clear Filter</button>
        </div>
      </section>

      <div className="grid grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
        <StatCard title="Realized Revenue" value={money(realizedRevenue)} icon={BarChart3} />
        <StatCard title="Orders in Range" value={filteredOrders.length} icon={ShoppingBag} />
        <StatCard title="Pending Orders" value={pendingOrders.length} icon={AlertCircle} />
        <StatCard title="Delivered Revenue in Range" value={money(delivered.reduce((sum, order) => sum + Number(order.grand_total ?? order.total ?? 0), 0))} icon={BarChart3} />
        <StatCard title="Customers" value={customers} icon={Users} />
        <StatCard title="Products" value={products.length} icon={Package} />
        <StatCard title="Awaiting Shipment" value={awaitingShipment.length} icon={Package} />
        <StatCard title="Cancelled Orders" value={cancelledOrders.length} icon={XCircle} />
        <StatCard title="Avg. Delivered Order" value={money(averageDeliveredOrder)} icon={BarChart3} />
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-5">
        <section className="bg-white rounded-xl border p-5 xl:col-span-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
            <div>
              <h3 className="font-bold text-lg text-gray-900">Order Fulfilment</h3>
              <p className="text-sm text-gray-500">How orders are progressing through your store</p>
            </div>
            <div className="text-sm font-semibold text-primary">{deliveredRate}% delivered</div>
          </div>
          <div className="h-2 rounded-full bg-gray-100 overflow-hidden mb-5">
            <div className="h-full rounded-full bg-primary" style={{ width: `${deliveredRate}%` }} />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              { label: 'Pending', count: filteredOrders.filter((o) => ['Pending', 'Order Placed'].includes(String(o.status || ''))).length, tone: 'bg-amber-50 text-amber-800' },
              { label: 'Confirmed / Processing', count: awaitingShipment.length, tone: 'bg-blue-50 text-blue-800' },
              { label: 'Shipped', count: filteredOrders.filter((o) => o.status === 'Shipped').length, tone: 'bg-cyan-50 text-cyan-800' },
              { label: 'Delivered', count: delivered.length, tone: 'bg-green-50 text-green-800' },
              { label: 'Cancelled', count: cancelledOrders.length, tone: 'bg-red-50 text-red-800' },
              { label: 'All Orders', count: filteredOrders.length, tone: 'bg-gray-50 text-gray-800' },
            ].map((item) => (
              <div key={item.label} className={`rounded-lg p-3 ${item.tone}`}>
                <div className="text-xs opacity-80">{item.label}</div>
                <div className="text-xl font-bold mt-1">{item.count}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white rounded-xl border p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-bold text-lg text-gray-900">Stock Alerts</h3>
              <p className="text-sm text-gray-500">Active products with 5 or fewer in stock</p>
            </div>
            <Package className="w-5 h-5 text-primary shrink-0" />
          </div>
          {lowStockProducts.length === 0 ? (
            <p className="text-sm text-gray-500 py-4">No low-stock products found.</p>
          ) : (
            <div className="space-y-3">
              {lowStockProducts.map((product, index) => (
                <div key={product.id || product.sku || index} className="flex items-center justify-between gap-3 border-b last:border-0 pb-3 last:pb-0">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{product.name_bn || product.name_en || product.name || 'Product'}</div>
                    <div className="text-xs text-gray-500">{product.sku || 'No SKU'}</div>
                  </div>
                  <span className={`shrink-0 text-xs font-semibold rounded-full px-2 py-1 ${Number(product.stock ?? product.quantity ?? 0) <= 0 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                    {Number(product.stock ?? product.quantity ?? 0) <= 0 ? 'Out of stock' : `${Number(product.stock ?? product.quantity ?? 0)} left`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="grid xl:grid-cols-2 gap-6 mt-6">
        <div className="bg-white rounded-xl border p-5">
          <h3 className="font-bold text-lg mb-5">
            Delivered Sales — Last 6 Months
          </h3>

          <div className="h-64 flex items-end gap-3">
            {monthlySales.map((item) => {
              const max = Math.max(
                ...monthlySales.map(
                  (x) => x.value
                ),
                1
              );

              const height =
                item.value > 0
                  ? Math.max(
                      (item.value / max) * 100,
                      5
                    )
                  : 4;

              return (
                <div
                  key={item.label}
                  className="flex-1 h-full flex flex-col justify-end items-center gap-2"
                >
                  <div className="text-[10px] text-gray-500">
                    {item.value
                      ? money(item.value)
                      : ''}
                  </div>

                  <div
                    className="w-full max-w-12 bg-primary rounded-t"
                    style={{
                      height: `${height}%`,
                    }}
                  />

                  <div className="text-xs text-gray-500">
                    {item.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-xl border p-5">
          <h3 className="font-bold text-lg mb-5">
            Top Selling Products
          </h3>

          {topProducts.length === 0 ? (
            <EmptyState text="No delivered product sales yet." />
          ) : (
            <div className="space-y-4">
              {topProducts.map((item, index) => (
                <div
                  key={`${item.name}-${index}`}
                  className="flex items-center justify-between border-b last:border-0 pb-3 last:pb-0"
                >
                  <div>
                    <div className="font-medium">
                      {item.name}
                    </div>

                    <div className="text-xs text-gray-500">
                      Rank #{index + 1}
                    </div>
                  </div>

                  <div className="font-semibold">
                    {item.quantity}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border mt-6 overflow-hidden">
        <div className="p-5 border-b">
          <h3 className="font-bold text-lg">
            Recent Orders ({filteredOrders.length})
          </h3>
        </div>

        {filteredOrders.length === 0 ? (
          <EmptyState text="No orders found for this date range." />
        ) : (
          <div className="divide-y">
            {filteredOrders.slice(0, 8).map((order) => (
              <div
                key={order.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold">
                    #
                    {order.order_number ||
                      order.id?.slice(0, 8)}
                  </div>

                  <div className="text-sm text-gray-500">
                    {order.customer_name || '-'}
                  </div>

                  <div className="text-xs text-gray-400">
                    {dateTime(order.created_at)}
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <div className="font-semibold">
                    {money(
                      order.grand_total ??
                        order.total
                    )}
                  </div>

                  <StatusBadge
                    status={order.status}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* =========================================================
   STATUS BADGE
========================================================= */

function StatusBadge({
  status,
}: {
  status: string;
}) {
  const styles: Record<string, string> = {
    Pending:
      'bg-yellow-100 text-yellow-700',
    'Order Placed':
      'bg-blue-100 text-blue-700',
    Confirmed:
      'bg-indigo-100 text-indigo-700',
    Processing:
      'bg-purple-100 text-purple-700',
    Shipped:
      'bg-cyan-100 text-cyan-700',
    Delivered:
      'bg-green-100 text-green-700',
    Cancelled:
      'bg-red-100 text-red-700',
  };

  return (
    <span
      className={`inline-flex mt-1 px-2 py-1 rounded-full text-xs ${
        styles[status] ||
        'bg-gray-100 text-gray-700'
      }`}
    >
      {status || 'Unknown'}
    </span>
  );
}

/* =========================================================
   PRODUCTS
========================================================= */

function ProductsView() {
  const emptyForm = {
    name_en: '',
    name_bn: '',
    slug: '',
    sku: '',
    price: '',
    old_price: '',
    stock: '0',
    size_bn: '',
    category_id: '',
    subcategory: '',
    short_description_bn: '',
    description_bn: '',
    description_en: '',
    benefits_bn: '',
    how_to_use_bn: '',
    ingredients_bn: '',
    who_is_it_for_bn: '',
    storage_bn: '',
    notes_bn: '',
    image_url: '',
    is_active: true,
    is_best_seller: false,
    is_new: false,
    is_on_sale: false,
    is_featured: false,
  };

  const [products, setProducts] =
    useState<Product[]>([]);
  const [categories, setCategories] =
    useState<Category[]>([]);

  const [form, setForm] =
    useState<any>(emptyForm);

  const [editingId, setEditingId] =
    useState<string | null>(null);

  const [showForm, setShowForm] =
    useState(false);

  const [loading, setLoading] =
    useState(true);

  const [saving, setSaving] =
    useState(false);

  const [uploading, setUploading] =
    useState(false);

  const [error, setError] =
    useState('');

  const [search, setSearch] =
    useState('');

  const [categoryFilter, setCategoryFilter] =
    useState('');

  const load = async () => {
    setLoading(true);
    setError('');

    try {
      const [
        { data: productsData, error: productsError },
        { data: categoriesData, error: categoriesError },
      ] = await Promise.all([
        supabase
          .from('products')
          .select('*')
          .order('created_at', {
            ascending: false,
          }),

        supabase
          .from('categories')
          .select('*')
          .order('sort_order', {
            ascending: true,
          }),
      ]);

      if (productsError) throw productsError;
      if (categoriesError) throw categoriesError;

      setProducts(productsData || []);
      setCategories(categoriesData || []);
    } catch (err: any) {
      setError(
        err.message || 'Products load failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();

    return products.filter((product) => {
      const matchesSearch =
        !q ||
        String(product.name_en || '')
          .toLowerCase()
          .includes(q) ||
        String(product.name_bn || '')
          .toLowerCase()
          .includes(q) ||
        String(product.sku || '')
          .toLowerCase()
          .includes(q);

      const matchesCategory =
        !categoryFilter ||
        product.category_id === categoryFilter;

      return (
        matchesSearch && matchesCategory
      );
    });
  }, [
    products,
    search,
    categoryFilter,
  ]);

  const saveProduct = async (
    e: FormEvent
  ) => {
    e.preventDefault();

    setSaving(true);
    setError('');

    try {
      if (!form.name_en.trim() &&
          !form.name_bn.trim()) {
        throw new Error(
          'Product name is required.'
        );
      }

      const productName = form.name_en.trim() || form.name_bn.trim();
      const generatedSlug = slugify(productName);
      const generatedSku = form.sku.trim() || 
        `HBC-${(generatedSlug || 'PRODUCT').replace(/-/g, '').slice(0, 10).toUpperCase()}-${Date.now().toString().slice(-5)}`;

      const payload = {
        name_en: form.name_en.trim(),
        name_bn: form.name_bn.trim(),
        slug: form.slug.trim() || generatedSlug,
        sku: generatedSku,
        price: Number(form.price || 0),
        old_price:
          form.old_price === ''
            ? null
            : Number(form.old_price),
        stock: Math.max(
          0,
          Number(form.stock || 0)
        ),
        size_bn: form.size_bn.trim(),
        category_id:
          form.category_id || null,
        subcategory:
          form.subcategory.trim(),
        short_description_bn:
          form.short_description_bn.trim(),
        description_bn:
          form.description_bn.trim(),
        description_en:
          form.description_en.trim(),
        benefits_bn:
          form.benefits_bn.trim(),
        how_to_use_bn:
          form.how_to_use_bn.trim(),
        ingredients_bn:
          form.ingredients_bn.trim(),
        who_is_it_for_bn:
          form.who_is_it_for_bn.trim(),
        storage_bn:
          form.storage_bn.trim(),
        notes_bn:
          form.notes_bn.trim(),
        image_url:
          form.image_url.trim(),
        is_active:
          Boolean(form.is_active),
        is_best_seller:
          Boolean(form.is_best_seller),
        is_new:
          Boolean(form.is_new),
        is_on_sale:
          Boolean(form.is_on_sale),
        is_featured:
          Boolean(form.is_featured),
        updated_at:
          new Date().toISOString(),
      };

      if (editingId) {
        const { error } =
          await supabase
            .from('products')
            .update(payload)
            .eq('id', editingId);

        if (error) throw error;
      } else {
        const { error } =
          await supabase
            .from('products')
            .insert(payload);

        if (error) throw error;
      }

      setForm(emptyForm);
      setEditingId(null);
      setShowForm(false);

      await load();
    } catch (err: any) {
      setError(
        err.message || 'Product save failed.'
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (
    product: Product
  ) => {
    if (
      !window.confirm(
        `Delete "${
          product.name_en ||
          product.name_bn ||
          'this product'
        }"?`
      )
    ) {
      return;
    }

    try {
      const { error } =
        await supabase
          .from('products')
          .delete()
          .eq('id', product.id);

      if (error) throw error;

      await load();
    } catch (err: any) {
      setError(
        err.message || 'Product delete failed.'
      );
    }
  };

  const uploadProductImage = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];

    if (!file) return;

    setUploading(true);
    setError('');

    try {
      const url = await uploadImage(
        file,
        'products'
      );

      setForm((p: any) => ({
        ...p,
        image_url: url,
      }));
    } catch (err: any) {
      setError(
        err.message || 'Image upload failed.'
      );
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const startEdit = (product: Product) => {
    setEditingId(product.id);

    setForm({
      ...emptyForm,
      name_en: product.name_en || '',
      name_bn: product.name_bn || '',
      slug: product.slug || '',
      sku: product.sku || '',
      price: String(product.price ?? ''),
      old_price:
        product.old_price == null
          ? ''
          : String(product.old_price),
      stock: String(product.stock ?? 0),
      size_bn: product.size_bn || '',
      category_id:
        product.category_id || '',
      subcategory:
        product.subcategory || '',
      short_description_bn:
        product.short_description_bn || '',
      description_bn:
        product.description_bn || '',
      description_en:
        product.description_en || '',
      benefits_bn:
        product.benefits_bn || '',
      how_to_use_bn:
        product.how_to_use_bn || '',
      ingredients_bn:
        product.ingredients_bn || '',
      who_is_it_for_bn:
        product.who_is_it_for_bn || '',
      storage_bn:
        product.storage_bn || '',
      notes_bn:
        product.notes_bn || '',
      image_url:
        product.image_url || '',
      is_active:
        product.is_active ?? true,
      is_best_seller:
        product.is_best_seller ?? false,
      is_new:
        product.is_new ?? false,
      is_on_sale:
        product.is_on_sale ?? false,
      is_featured:
        product.is_featured ?? false,
    });

    setShowForm(true);
    setError('');
  };

  if (loading) return <LoadingBox />;

  return (
    <div>
      <PageHeader
        title="Products"
        description={`${products.length} products`}
        action={
          <button
            onClick={() => {
              setEditingId(null);
              setForm(emptyForm);
              setShowForm(true);
              setError('');
            }}
            className="btn-primary px-4 py-2 rounded-lg flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Add Product
          </button>
        }
      />

      <ErrorBox error={error} retry={load} />

      {showForm && (
        <div className="bg-white rounded-xl border p-5 mb-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="font-bold text-lg">
              {editingId
                ? 'Edit Product'
                : 'Add Product'}
            </h3>

            <button
              onClick={() =>
                setShowForm(false)
              }
            >
              <X />
            </button>
          </div>

          <form
            onSubmit={saveProduct}
            className="space-y-5"
          >
            <div className="grid md:grid-cols-2 gap-4">
              <Input
                label="Product Name English"
                required
                value={form.name_en}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    name_en: value,
                    slug: p.slug && p.slug !== slugify(p.name_en || '')
                      ? p.slug
                      : slugify(value),
                  }))
                }
              />

              <Input
                label="Product Name Bangla"
                value={form.name_bn}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    name_bn: value,
                  }))
                }
              />

              <Input
                label="Slug"
                value={form.slug}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    slug: value,
                  }))
                }
              />
              <p className="-mt-3 text-xs text-gray-500 md:col-start-1">Product name থেকে Slug automatic তৈরি হবে। চাইলে পরে পরিবর্তন করতে পারবে।</p>

              <Input
                label="SKU"
                value={form.sku}
                placeholder="খালি রাখলে automatic হবে"
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    sku: value,
                  }))
                }
              />
              <p className="-mt-3 text-xs text-gray-500 md:col-start-2">SKU খালি রাখলে system automatic unique-style code তৈরি করবে।</p>

              <Input
                label="Price"
                type="number"
                value={form.price}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    price: value,
                  }))
                }
              />

              <Input
                label="Old Price"
                type="number"
                value={form.old_price}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    old_price: value,
                  }))
                }
              />

              <Input
                label="Stock"
                type="number"
                value={form.stock}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    stock: value,
                  }))
                }
              />

              <Input
                label="Size"
                value={form.size_bn}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    size_bn: value,
                  }))
                }
              />

              <Select
                label="Category"
                value={form.category_id}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    category_id: value,
                  }))
                }
                options={[
                  {
                    value: '',
                    label: 'Select Category',
                  },
                  ...categories.map(
                    (category) => ({
                      value: category.id,
                      label:
                        category.name_en ||
                        category.name_bn,
                    })
                  ),
                ]}
              />

              <Input
                label="Subcategory"
                value={form.subcategory}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    subcategory: value,
                  }))
                }
              />
            </div>

            <TextArea
              label="Short Description"
              value={
                form.short_description_bn
              }
              onChange={(value) =>
                setForm((p: any) => ({
                  ...p,
                  short_description_bn:
                    value,
                }))
              }
            />

            <TextArea
              label="Description Bangla"
              value={form.description_bn}
              onChange={(value) =>
                setForm((p: any) => ({
                  ...p,
                  description_bn: value,
                }))
              }
            />

            <TextArea
              label="Description English"
              value={form.description_en}
              onChange={(value) =>
                setForm((p: any) => ({
                  ...p,
                  description_en: value,
                }))
              }
            />

            <div className="grid md:grid-cols-2 gap-4">
              <TextArea
                label="Benefits"
                value={form.benefits_bn}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    benefits_bn: value,
                  }))
                }
              />

              <TextArea
                label="How To Use"
                value={form.how_to_use_bn}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    how_to_use_bn: value,
                  }))
                }
              />

              <TextArea
                label="Ingredients"
                value={form.ingredients_bn}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    ingredients_bn: value,
                  }))
                }
              />

              <TextArea
                label="Who Is It For"
                value={
                  form.who_is_it_for_bn
                }
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    who_is_it_for_bn: value,
                  }))
                }
              />

              <TextArea
                label="Storage"
                value={form.storage_bn}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    storage_bn: value,
                  }))
                }
              />

              <TextArea
                label="Notes"
                value={form.notes_bn}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    notes_bn: value,
                  }))
                }
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">
                Product Image
              </label>
              <p className="mb-2 text-xs text-gray-500">Recommended image size: 1200 × 1200 px (square).</p>

              <div className="flex flex-col sm:flex-row gap-3">
                <label className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border cursor-pointer hover:bg-gray-50">
                  {uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}

                  {uploading
                    ? 'Uploading...'
                    : 'Upload Image'}

                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={
                      uploadProductImage
                    }
                    disabled={uploading}
                  />
                </label>

                <input
                  value={form.image_url}
                  onChange={(e) =>
                    setForm((p: any) => ({
                      ...p,
                      image_url:
                        e.target.value,
                    }))
                  }
                  placeholder="Or paste image URL"
                  className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              {form.image_url && (
                <img
                  src={form.image_url}
                  alt=""
                  className="w-32 h-32 object-cover rounded-lg border mt-3"
                />
              )}
            </div>

            <div className="flex flex-wrap gap-5">
              <Checkbox
                label="Active"
                checked={form.is_active}
                onChange={(checked) =>
                  setForm((p: any) => ({
                    ...p,
                    is_active: checked,
                  }))
                }
              />

              <Checkbox
                label="Best Seller"
                checked={
                  form.is_best_seller
                }
                onChange={(checked) =>
                  setForm((p: any) => ({
                    ...p,
                    is_best_seller:
                      checked,
                  }))
                }
              />

              <Checkbox
                label="New"
                checked={form.is_new}
                onChange={(checked) =>
                  setForm((p: any) => ({
                    ...p,
                    is_new: checked,
                  }))
                }
              />

              <Checkbox
                label="On Sale"
                checked={form.is_on_sale}
                onChange={(checked) =>
                  setForm((p: any) => ({
                    ...p,
                    is_on_sale: checked,
                  }))
                }
              />

              <Checkbox
                label="Featured"
                checked={form.is_featured}
                onChange={(checked) =>
                  setForm((p: any) => ({
                    ...p,
                    is_featured: checked,
                  }))
                }
              />
            </div>

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={saving}
                className="btn-primary px-5 py-2.5 rounded-lg flex items-center gap-2"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}

                {editingId
                  ? 'Update'
                  : 'Save'}
              </button>

              <button
                type="button"
                onClick={() =>
                  setShowForm(false)
                }
                className="px-5 py-2.5 rounded-lg border"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white rounded-xl border p-4 mb-5">
        <div className="grid md:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />

            <input
              value={search}
              onChange={(e) =>
                setSearch(e.target.value)
              }
              placeholder="Search product, SKU..."
              className="w-full border border-gray-300 rounded-lg pl-9 pr-3 py-2 text-sm"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(
                e.target.value
              )
            }
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          >
            <option value="">
              All Categories
            </option>

            {categories.map((category) => (
              <option
                key={category.id}
                value={category.id}
              >
                {category.name_en ||
                  category.name_bn}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b">
                <th className="text-left px-4 py-3">
                  Product
                </th>
                <th className="text-left px-4 py-3">
                  SKU
                </th>
                <th className="text-left px-4 py-3">
                  Price
                </th>
                <th className="text-left px-4 py-3">
                  Stock
                </th>
                <th className="text-left px-4 py-3">
                  Status
                </th>
                <th className="text-right px-4 py-3">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody>
              {filtered.map((product) => (
                <tr
                  key={product.id}
                  className="border-b last:border-0"
                >
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-3">
                      {product.image_url ? (
                        <img
                          src={
                            product.image_url
                          }
                          alt=""
                          className="w-12 h-12 rounded-lg object-cover"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center">
                          <Package className="w-5 h-5 text-gray-400" />
                        </div>
                      )}

                      <div>
                        <div className="font-medium">
                          {product.name_en ||
                            product.name_bn}
                        </div>

                        {product.name_bn &&
                          product.name_en && (
                            <div className="text-xs text-gray-500">
                              {product.name_bn}
                            </div>
                          )}
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-4">
                    {product.sku || '-'}
                  </td>

                  <td className="px-4 py-4 font-medium">
                    {money(product.price)}
                  </td>

                  <td className="px-4 py-4">
                    {Number(product.stock || 0)}
                  </td>

                  <td className="px-4 py-4">
                    {product.is_active ? (
                      <span className="text-green-600">
                        Active
                      </span>
                    ) : (
                      <span className="text-red-600">
                        Inactive
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() =>
                          startEdit(product)
                        }
                        className="p-2 rounded-lg hover:bg-gray-100"
                      >
                        <Edit className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() =>
                          deleteProduct(product)
                        }
                        className="p-2 rounded-lg hover:bg-red-50 text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && (
          <EmptyState text="No products found." />
        )}
      </div>
    </div>
  );
}

/* =========================================================
   CATEGORIES
========================================================= */

function CategoriesView() {
  const emptyForm = {
    name_bn: '',
    name_en: '',
    slug: '',
    description_bn: '',
    image_url: '',
    sort_order: '0',
    is_active: true,
  };

  const [categories, setCategories] =
    useState<Category[]>([]);

  const [products, setProducts] =
    useState<Product[]>([]);

  const [form, setForm] =
    useState<any>(emptyForm);

  const [editingId, setEditingId] =
    useState<string | null>(null);

  const [showForm, setShowForm] =
    useState(false);

  const [loading, setLoading] =
    useState(true);

  const [saving, setSaving] =
    useState(false);

  const [uploading, setUploading] =
    useState(false);

  const [error, setError] =
    useState('');

  const load = async () => {
    setLoading(true);
    setError('');

    try {
      const [
        { data: categoriesData, error: categoriesError },
        { data: productsData, error: productsError },
      ] = await Promise.all([
        supabase
          .from('categories')
          .select('*')
          .order('sort_order', {
            ascending: true,
          }),

        supabase
          .from('products')
          .select('id,category_id'),
      ]);

      if (categoriesError)
        throw categoriesError;

      if (productsError)
        throw productsError;

      setCategories(categoriesData || []);
      setProducts(productsData || []);
    } catch (err: any) {
      setError(
        err.message || 'Categories load failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveCategory = async (
    e: FormEvent
  ) => {
    e.preventDefault();

    setSaving(true);
    setError('');

    try {
      const payload = {
        name_bn: form.name_bn.trim(),
        name_en: form.name_en.trim(),
        slug:
          form.slug.trim() ||
          slugify(
            form.name_en ||
              form.name_bn
          ),
        description_bn:
          form.description_bn.trim(),
        image_url:
          form.image_url.trim(),
        sort_order: Number(
          form.sort_order || 0
        ),
        is_active:
          Boolean(form.is_active),
      };

      if (editingId) {
        const { error } =
          await supabase
            .from('categories')
            .update(payload)
            .eq('id', editingId);

        if (error) throw error;
      } else {
        const { error } =
          await supabase
            .from('categories')
            .insert(payload);

        if (error) throw error;
      }

      setForm(emptyForm);
      setEditingId(null);
      setShowForm(false);

      await load();
    } catch (err: any) {
      setError(
        err.message || 'Category save failed.'
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteCategory = async (
    category: Category
  ) => {
    const linkedProducts =
      products.filter(
        (product) =>
          product.category_id ===
          category.id
      ).length;

    if (linkedProducts > 0) {
      if (
        !window.confirm(
          `এই category-তে ${linkedProducts}টি product আছে। Delete না করে Inactive করতে চান?`
        )
      ) {
        return;
      }

      try {
        const { error } =
          await supabase
            .from('categories')
            .update({
              is_active: false,
            })
            .eq('id', category.id);

        if (error) throw error;

        await load();
      } catch (err: any) {
        setError(
          err.message ||
            'Category update failed.'
        );
      }

      return;
    }

    if (
      !window.confirm(
        `Delete "${
          category.name_en ||
          category.name_bn
        }"?`
      )
    ) {
      return;
    }

    try {
      const { error } =
        await supabase
          .from('categories')
          .delete()
          .eq('id', category.id);

      if (error) throw error;

      await load();
    } catch (err: any) {
      setError(
        err.message ||
          'Category delete failed.'
      );
    }
  };

  const uploadCategoryImage = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];

    if (!file) return;

    setUploading(true);
    setError('');

    try {
      const url = await uploadImage(
        file,
        'categories'
      );

      setForm((p: any) => ({
        ...p,
        image_url: url,
      }));
    } catch (err: any) {
      setError(
        err.message ||
          'Image upload failed.'
      );
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  if (loading) return <LoadingBox />;

  return (
    <div>
      <PageHeader
        title="Categories"
        description={`${categories.length} categories`}
        action={
          <button
            onClick={() => {
              setEditingId(null);
              setForm(emptyForm);
              setShowForm(true);
              setError('');
            }}
            className="btn-primary px-4 py-2 rounded-lg flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Add Category
          </button>
        }
      />

      <ErrorBox error={error} retry={load} />

      {showForm && (
        <div className="bg-white rounded-xl border p-5 mb-6">
          <div className="flex justify-between items-center mb-5">
            <h3 className="font-bold text-lg">
              {editingId
                ? 'Edit Category'
                : 'Add Category'}
            </h3>

            <button
              onClick={() =>
                setShowForm(false)
              }
            >
              <X />
            </button>
          </div>

          <form
            onSubmit={saveCategory}
            className="space-y-4"
          >
            <div className="grid md:grid-cols-2 gap-4">
              <Input
                label="Category Name English"
                required
                value={form.name_en}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    name_en: value,
                  }))
                }
              />

              <Input
                label="Category Name Bangla"
                value={form.name_bn}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    name_bn: value,
                  }))
                }
              />

              <Input
                label="Slug"
                value={form.slug}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    slug: value,
                  }))
                }
              />

              <Input
                label="Sort Order"
                type="number"
                value={form.sort_order}
                onChange={(value) =>
                  setForm((p: any) => ({
                    ...p,
                    sort_order: value,
                  }))
                }
              />
            </div>

            <TextArea
              label="Description"
              value={form.description_bn}
              onChange={(value) =>
                setForm((p: any) => ({
                  ...p,
                  description_bn: value,
                }))
              }
            />

            <div>
              <label className="block text-sm font-medium mb-2">
                Category Image
              </label>
              <p className="mb-2 text-xs text-gray-500">Recommended image size: 1000 × 1250 px (4:5 portrait).</p>

              <div className="flex flex-col sm:flex-row gap-3">
                <label className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border cursor-pointer hover:bg-gray-50">
                  {uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}

                  {uploading
                    ? 'Uploading...'
                    : 'Upload Image'}

                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={
                      uploadCategoryImage
                    }
                    disabled={uploading}
                  />
                </label>

                <input
                  value={form.image_url}
                  onChange={(e) =>
                    setForm((p: any) => ({
                      ...p,
                      image_url:
                        e.target.value,
                    }))
                  }
                  placeholder="Or paste image URL"
                  className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              {form.image_url && (
                <img
                  src={form.image_url}
                  alt=""
                  className="w-32 h-32 object-cover rounded-lg border mt-3"
                />
              )}
            </div>

            <Checkbox
              label="Active"
              checked={form.is_active}
              onChange={(checked) =>
                setForm((p: any) => ({
                  ...p,
                  is_active: checked,
                }))
              }
            />

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={saving}
                className="btn-primary px-5 py-2.5 rounded-lg flex items-center gap-2"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}

                {editingId
                  ? 'Update'
                  : 'Save'}
              </button>

              <button
                type="button"
                onClick={() =>
                  setShowForm(false)
                }
                className="px-5 py-2.5 rounded-lg border"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {categories.map((category) => {
          const productCount =
            products.filter(
              (product) =>
                product.category_id ===
                category.id
            ).length;

          return (
            <div
              key={category.id}
              className="bg-white rounded-xl border border-gray-200 p-4"
            >
              <div className="flex gap-4">
                {category.image_url ? (
                  <img
                    src={category.image_url}
                    alt=""
                    className="w-20 h-20 rounded-lg object-cover"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-lg bg-gray-100 flex items-center justify-center">
                    <FolderTree className="w-7 h-7 text-gray-400" />
                  </div>
                )}

                <div className="flex-1">
                  <div className="font-bold">
                    {category.name_en ||
                      category.name_bn}
                  </div>

                  <div className="text-sm text-gray-500">
                    {category.name_bn}
                  </div>

                  <div className="text-xs text-gray-500 mt-2">
                    {productCount} products
                  </div>

                  <div className="mt-2">
                    {category.is_active ? (
                      <span className="text-green-600 text-xs">
                        Active
                      </span>
                    ) : (
                      <span className="text-red-600 text-xs">
                        Inactive
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 mt-4">
                <button
                  onClick={() => {
                    setEditingId(
                      category.id
                    );

                    setForm({
                      name_bn:
                        category.name_bn ||
                        '',
                      name_en:
                        category.name_en ||
                        '',
                      slug:
                        category.slug || '',
                      description_bn:
                        category.description_bn ||
                        '',
                      image_url:
                        category.image_url ||
                        '',
                      sort_order: String(
                        category.sort_order ??
                          0
                      ),
                      is_active:
                        category.is_active ??
                        true,
                    });

                    setShowForm(true);
                    setError('');
                  }}
                  className="p-2 rounded-lg hover:bg-gray-100"
                >
                  <Edit className="w-4 h-4" />
                </button>

                <button
                  onClick={() =>
                    deleteCategory(
                      category
                    )
                  }
                  className="p-2 rounded-lg hover:bg-red-50 text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {categories.length === 0 && (
        <div className="bg-white rounded-xl border">
          <EmptyState text="No categories found." />
        </div>
      )}
    </div>
  );
}

/* =========================================================
   ORDERS
========================================================= */

function OrdersView({ isAdmin }: { isAdmin: boolean }) {
  // Compact order rows + dedicated View modal.
  const [orders, setOrders] = useState<Order[]>([]);
  const [failedCheckouts, setFailedCheckouts] = useState<FailedCheckout[]>([]);
  const [expandedFailedCheckout, setExpandedFailedCheckout] = useState<string | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [districts, setDistricts] = useState<any[]>([]);
  const [thanas, setThanas] = useState<any[]>([]);
  const [locationLoading, setLocationLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const [viewOrder, setViewOrder] = useState<Order | null>(null);
  const [editDiscount, setEditDiscount] = useState('');
  const [editFreeDelivery, setEditFreeDelivery] = useState(false);
  const [editAdvancePayment, setEditAdvancePayment] = useState('0');
  const [editDeliveryCharge, setEditDeliveryCharge] = useState('0');
  const [editStatus, setEditStatus] = useState('Pending');
  const [editCustomerForm, setEditCustomerForm] = useState<any>({});
  const [internalOrderNotes, setInternalOrderNotes] = useState<any[]>([]);
  const [internalNoteDraft, setInternalNoteDraft] = useState('');
  const [editItemDrafts, setEditItemDrafts] = useState<Record<string, { price: string; quantity: string }>>({});
  const [editAddingProduct, setEditAddingProduct] = useState('');
  const [editAddingQty, setEditAddingQty] = useState('1');
  const [savingOrderEdit, setSavingOrderEdit] = useState(false);
  const [showManualOrder, setShowManualOrder] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualForm, setManualForm] = useState({ name:'', phone:'', district:'', area:'', address:'', note:'', discount:'0', freeDelivery:false });
  const [manualItems, setManualItems] = useState<{ productId: string; quantity: string }[]>([]);
  const [updating, setUpdating] = useState<string | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState('Confirmed');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMessage, setBulkMessage] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');

    try {
      const [
        { data: ordersData, error: ordersError },
        { data: itemsData, error: itemsError },
        { data: productsData, error: productsError },
      ] = await Promise.all([
        supabase
          .from('orders')
          .select('*')
          .order('created_at', { ascending: false }),

        supabase
          .from('order_items')
          .select('*')
          .order('created_at', { ascending: true }),

        supabase
          .from('products')
          .select('*')
          .eq('is_active', true)
          .order('name_en', { ascending: true }),
      ]);

      if (ordersError) throw ordersError;
      if (itemsError) throw itemsError;
      if (productsError) throw productsError;

      setOrders(ordersData || []);
      setItems(itemsData || []);
      setProducts(productsData || []);
      // Failed leads are optional: never let their RPC permissions affect normal order loading.
      try {
        const { data: failedData, error: failedError } = await supabase.rpc('get_failed_checkouts_admin');
        setFailedCheckouts(failedError ? [] : ((failedData || []) as FailedCheckout[]));
      } catch {
        setFailedCheckouts([]);
      }
    } catch (err: any) {
      setError(err.message || 'Orders load failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    getSettings().then(setSettings).catch((err) => {
      console.error('Settings load failed:', err);
    });
    getDistricts()
      .then((data) => {
        setDistricts(data || []);
      })
      .catch((err) => {
        console.error('District load failed:', err);
      })
      .finally(() => setLocationLoading(false));
  }, []);

  useEffect(() => {
    if (!manualForm.district || districts.length === 0) {
      setThanas([]);
      return;
    }

    const selected = districts.find(
      (item) => item.bn_name === manualForm.district
    );
    if (!selected) return;

    getThanas(selected.id)
      .then((data) => {
        const locationList =
          manualForm.district === 'ঢাকা'
            ? [
                ...DHAKA_CITY_THANAS.map((name: string, index: number) => ({
                  id: `dhaka-city-${index}`,
                  name,
                  bn_name: name,
                })),
                ...(data || []),
              ]
            : (data || []);

        setThanas(locationList);

        if (
          manualForm.area &&
          !locationList.some(
            (item) => item.bn_name === manualForm.area
          )
        ) {
          setManualForm((prev) => ({ ...prev, area: '' }));
        }
      })
      .catch((err) => {
        console.error('Thana load failed:', err);
        setThanas([]);
      });
  }, [manualForm.district, districts]);

  const updateStatus = async (order: Order, status: string) => {
    setUpdating(order.id);
    setError('');

    try {
      const updatedAt = new Date().toISOString();

      const { error } = await supabase
        .from('orders')
        .update({
          status,
          updated_at: updatedAt,
        })
        .eq('id', order.id);

      if (error) throw error;

      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id
            ? {
                ...item,
                status,
                updated_at: updatedAt,
              }
            : item
        )
      );

      // When an admin confirms an order, send it to every enabled
      // order-management connector configured in Admin > Settings.
      if (status === 'Confirmed' && order.status !== 'Confirmed') {
        try {
          const { data: connectors, error: connectorError } =
            await supabase.rpc('get_admin_order_management_integrations');

          if (!connectorError) {
            const enabledIds = (connectors || [])
              .filter((item: any) => item.enabled && item.id)
              .map((item: any) => item.id);

            if (enabledIds.length > 0) {
              const { data: transferResult, error: transferError } =
                await supabase.functions.invoke('order-management', {
                  body: {
                    action: 'create',
                    order_id: order.id,
                    integration_ids: enabledIds,
                  },
                });

              if (transferError) {
                console.error('Order Management integration error:', transferError);
              } else if (transferResult?.results) {
                const failed = transferResult.results.filter((item: any) => item.success === false);
                if (failed.length) {
                  console.error('Order Management transfer failed:', failed);
                }
              }
            }
          } else {
            console.error('Order Management connector load failed:', connectorError);
          }
        } catch (integrationError) {
          console.error('Order Management integration error:', integrationError);
        }
      }

      // When an admin confirms an order, create its Pathao shipment
      // automatically if Pathao is enabled in Admin > Integrations.
      if (status === 'Confirmed' && order.status !== 'Confirmed') {
        const { data: integrationResult, error: integrationError } =
          await supabase.functions.invoke('integrations', {
            body: {
              action: 'create_pathao_order',
              order_id: order.id,
            },
          });

        if (integrationError) {
          console.error('Pathao integration error:', integrationError);
        } else if (integrationResult?.success === false && !integrationResult?.skipped) {
          console.error('Pathao integration error:', integrationResult.message);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Status update failed.');
    } finally {
      setUpdating(null);
    }
  };


  const openOrderEditor = (order: Order) => {
    setViewOrder(order);
    setEditDiscount(String(Number(order.discount || 0)));
    setEditFreeDelivery(Number(order.delivery_charge || 0) === 0);
    setEditAdvancePayment(String(Number(order.advance_payment || 0)));
    setEditDeliveryCharge(String(Number(order.delivery_charge || 0)));
    setEditStatus(String(order.status || 'Pending') === 'Order Placed' ? 'Pending' : String(order.status || 'Pending'));
    const savedNotes = Array.isArray(order.internal_order_notes) ? order.internal_order_notes : [];
    setInternalOrderNotes(savedNotes.length ? savedNotes : (order.admin_note ? [{ text: String(order.admin_note), created_at: order.updated_at || order.created_at || new Date().toISOString(), legacy: true }] : []));
    setInternalNoteDraft('');
    setEditCustomerForm({ customer_name: order.customer_name || '', mobile: order.mobile || order.customer_phone || '', alt_phone: order.alt_phone || '', email: order.email || order.customer_email || '', district: order.district || '', area: order.area || '', address: order.address || '', order_note: order.order_note || order.note || '', admin_note: order.admin_note || '', payment_method: order.payment_method || 'Cash on Delivery', payment_status: order.payment_status || 'Unpaid' });
    setEditItemDrafts(Object.fromEntries(items.filter((item) => item.order_id === order.id).map((item) => [item.id, { price: String(Number(item.price || 0)), quantity: String(Number(item.quantity || 1)) }])));
  };

  const addInternalOrderNote = async () => {
    const noteText = internalNoteDraft.trim();
    if (!viewOrder || !noteText || savingOrderEdit) return;

    setSavingOrderEdit(true);
    setError('');
    try {
      const { data, error } = await supabase.rpc('add_internal_order_note', {
        p_order_id: viewOrder.id,
        p_text: noteText,
      });
      if (error) throw error;

      const { data: authData } = await supabase.auth.getUser();
      const nextNotes = Array.isArray(data) ? data : [...internalOrderNotes, {
        text: noteText,
        created_at: new Date().toISOString(),
        author: authData.user?.email || 'Staff',
        role: 'Staff',
      }];
      const updated = { ...viewOrder, internal_order_notes: nextNotes };
      setInternalOrderNotes(nextNotes);
      setViewOrder(updated);
      setOrders((prev) => prev.map((order) => order.id === updated.id ? updated : order));
      setInternalNoteDraft('');
    } catch (err: any) {
      setError(err.message || 'Internal note could not be saved.');
    } finally {
      setSavingOrderEdit(false);
    }
  };

  const deleteInternalOrderNote = async (displayIndex: number) => {
    if (!isAdmin || !viewOrder) return;
    const noteIndex = internalOrderNotes.length - 1 - displayIndex;
    if (noteIndex < 0 || noteIndex >= internalOrderNotes.length) return;
    if (!window.confirm('এই internal note-টি মুছে ফেলবেন?')) return;

    setSavingOrderEdit(true);
    setError('');
    try {
      const { data, error } = await supabase.rpc('delete_internal_order_note', {
        p_order_id: viewOrder.id,
        p_note_index: noteIndex,
      });
      if (error) throw error;
      const nextNotes = Array.isArray(data) ? data : internalOrderNotes.filter((_, index) => index !== noteIndex);
      const updated = { ...viewOrder, internal_order_notes: nextNotes };
      setInternalOrderNotes(nextNotes);
      setViewOrder(updated);
      setOrders((prev) => prev.map((order) => order.id === updated.id ? updated : order));
    } catch (err: any) {
      setError(err.message || 'Internal note could not be deleted.');
    } finally {
      setSavingOrderEdit(false);
    }
  };

  const deleteOrder = async (order: Order) => {
    const orderNumber = displayOrderNumber(order);
    if (!window.confirm(`Delete order #${orderNumber} permanently? This cannot be undone.`)) return;
    setUpdating(order.id); setError('');
    try {
      const { error } = await supabase.from('orders').delete().eq('id', order.id);
      if (error) throw error;
      setOrders((prev) => prev.filter((item) => item.id !== order.id));
      setItems((prev) => prev.filter((item) => item.order_id !== order.id));
      if (viewOrder?.id === order.id) setViewOrder(null);
    } catch (err: any) { setError(err.message || 'Order delete failed.'); }
    finally { setUpdating(null); }
  };

  const saveOrderEdits = async () => {
    if (!viewOrder) return;
    setSavingOrderEdit(true); setError('');
    try {
      const orderItems = itemsForOrder(viewOrder.id);
      const subtotal = orderItems.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0);
      const discount = Math.min(subtotal, Math.max(0, Number(editDiscount || 0)));
      const delivery = editFreeDelivery ? 0 : Math.max(0, Number(editDeliveryCharge || 0));
      const grandTotal = Math.max(0, subtotal - discount + delivery);
      const advancePayment = Math.min(grandTotal, Math.max(0, Number(editAdvancePayment || 0)));
      const customerName = String(editCustomerForm.customer_name || '').trim();
      const mobile = String(editCustomerForm.mobile || '').trim();
      if (!customerName || !mobile) throw new Error('Customer name and mobile number are required.');
      const customerUpdates = {
        customer_name: customerName, mobile, customer_phone: mobile,
        alt_phone: String(editCustomerForm.alt_phone || '').trim() || null,
        email: String(editCustomerForm.email || '').trim() || null,
        customer_email: String(editCustomerForm.email || '').trim() || null,
        district: String(editCustomerForm.district || '').trim() || null,
        area: String(editCustomerForm.area || '').trim() || null,
        address: String(editCustomerForm.address || '').trim() || null,
        order_note: String(editCustomerForm.order_note || '').trim() || null,
        admin_note: String(editCustomerForm.admin_note || '').trim() || null,
        payment_method: String(editCustomerForm.payment_method || '').trim() || 'Cash on Delivery',
        payment_status: String(editCustomerForm.payment_status || '').trim() || 'Unpaid',
        internal_order_notes: internalOrderNotes,
      };
      const dueAfterAdvance = Math.max(0, grandTotal - advancePayment);
      const { error } = await supabase.from('orders').update({ ...customerUpdates, subtotal, discount, delivery_charge: delivery, grand_total: grandTotal, total: dueAfterAdvance, advance_payment: advancePayment, updated_at: new Date().toISOString() }).eq('id', viewOrder.id);
      if (error) throw error;
      const updated = { ...viewOrder, ...customerUpdates, subtotal, discount, delivery_charge: delivery, grand_total: grandTotal, total: dueAfterAdvance, advance_payment: advancePayment };
      setViewOrder(updated); setOrders((prev) => prev.map((o) => o.id === updated.id ? updated : o));
      setEditDiscount(String(discount)); setEditDeliveryCharge(String(delivery)); setEditAdvancePayment(String(advancePayment));
      if (editStatus !== viewOrder.status) await updateStatus(updated, editStatus);
      setViewOrder(null);
    } catch (err:any) { setError(err.message || 'Order save failed.'); }
    finally { setSavingOrderEdit(false); }
  };

  const addProductToOrder = async () => {
    if (!viewOrder || !editAddingProduct) return;

    const product = products.find((p) => p.id === editAddingProduct);
    const quantity = Math.max(1, Number(editAddingQty || 1));
    if (!product) return;

    setSavingOrderEdit(true);
    setError('');

    try {
      const existing = items.find(
        (i) => i.order_id === viewOrder.id && i.product_id === product.id
      );

      if (existing) {
        const newQty = Number(existing.quantity || 0) + quantity;
        const { error } = await supabase
          .from('order_items')
          .update({ quantity: newQty })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('order_items')
          .insert({
            order_id: viewOrder.id,
            product_id: product.id,
            product_name: product.name_en || product.name_bn || product.name || 'Product',
            price: Number(product.sale_price ?? product.price ?? 0),
            quantity,
            image_url: product.image_url || null,
          });
        if (error) throw error;
      }

      const { data: refreshedItems, error: refreshError } = await supabase
        .from('order_items')
        .select('*')
        .eq('order_id', viewOrder.id)
        .order('created_at', { ascending: true });
      if (refreshError) throw refreshError;

      setItems((prev) => [
        ...prev.filter((i) => i.order_id !== viewOrder.id),
        ...(refreshedItems || []),
      ]);

      const subtotal = (refreshedItems || []).reduce(
        (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
        0
      );
      const discount = Math.min(subtotal, Math.max(0, Number(editDiscount || 0)));
      const delivery = editFreeDelivery ? 0 : Math.max(0, Number(editDeliveryCharge || 0));
      const grandTotal = Math.max(0, subtotal - discount + delivery);
      const advancePayment = Math.min(grandTotal, Math.max(0, Number(editAdvancePayment || 0)));
      const dueAfterAdvance = Math.max(0, grandTotal - advancePayment);

      const { error: totalError } = await supabase
        .from('orders')
        .update({
          subtotal,
          discount,
          delivery_charge: delivery,
          grand_total: grandTotal,
          total: dueAfterAdvance,
          advance_payment: advancePayment,
          updated_at: new Date().toISOString(),
        })
        .eq('id', viewOrder.id);
      if (totalError) throw totalError;

      const updatedView = {
        ...viewOrder,
        subtotal,
        discount,
        delivery_charge: delivery,
        grand_total: grandTotal,
        total: dueAfterAdvance,
        advance_payment: advancePayment,
      };
      setViewOrder(updatedView);
      setOrders((prev) => prev.map((o) => o.id === updatedView.id ? updatedView : o));

      setEditAddingProduct('');
      setEditAddingQty('1');
      setEditDeliveryCharge(String(delivery));
      setEditAdvancePayment(String(advancePayment));
      setEditItemDrafts(Object.fromEntries((refreshedItems || []).map((item: OrderItem) => [item.id, { price: String(Number(item.price || 0)), quantity: String(Number(item.quantity || 1)) }])));
    } catch (err:any) {
      setError(err.message || 'Product add failed.');
    } finally {
      setSavingOrderEdit(false);
    }
  };

  const saveOrderItemDraft = async (item: OrderItem) => {
    if (!viewOrder) return;
    const draft = editItemDrafts[item.id];
    const quantity = Math.floor(Number(draft?.quantity || 0));
    const price = Number(draft?.price || 0);
    if (!Number.isFinite(quantity) || quantity < 1 || !Number.isFinite(price) || price < 0) { setError('Quantity must be at least 1 and price cannot be negative.'); return; }
    setSavingOrderEdit(true); setError('');
    try {
      const { error } = await supabase.from('order_items').update({ quantity, price }).eq('id', item.id).eq('order_id', viewOrder.id);
      if (error) throw error;
      const updatedItems = items.map((current) => current.id === item.id ? { ...current, quantity, price } : current);
      setItems(updatedItems);
      const subtotal = updatedItems.filter((current) => current.order_id === viewOrder.id).reduce((sum, current) => sum + Number(current.price || 0) * Number(current.quantity || 0), 0);
      const discount = Math.min(subtotal, Math.max(0, Number(editDiscount || 0)));
      const delivery = editFreeDelivery ? 0 : Math.max(0, Number(editDeliveryCharge || 0));
      const grandTotal = Math.max(0, subtotal - discount + delivery);
      const advancePayment = Math.min(grandTotal, Math.max(0, Number(editAdvancePayment || 0)));
       const dueAfterAdvance = Math.max(0, grandTotal - advancePayment);
      const { error: totalError } = await supabase.from('orders').update({ subtotal, discount, delivery_charge: delivery, grand_total: grandTotal, total: dueAfterAdvance, advance_payment: advancePayment, updated_at: new Date().toISOString() }).eq('id', viewOrder.id);
      if (totalError) throw totalError;
      const updatedOrder = { ...viewOrder, subtotal, discount, delivery_charge: delivery, grand_total: grandTotal, total: dueAfterAdvance, advance_payment: advancePayment };
      setViewOrder(updatedOrder); setOrders((prev) => prev.map((order) => order.id === updatedOrder.id ? updatedOrder : order));
      setEditDiscount(String(discount)); setEditDeliveryCharge(String(delivery)); setEditAdvancePayment(String(advancePayment));
    } catch (err: any) { setError(err.message || 'Product update failed.'); }
    finally { setSavingOrderEdit(false); }
  };

  const removeProductFromOrder = async (item: OrderItem) => {
    if (!viewOrder) return;
    if (!window.confirm(`Remove "${item.product_name || 'this product'}" from order #${displayOrderNumber(viewOrder)}?`)) return;
    setSavingOrderEdit(true); setError('');
    try {
      const { error } = await supabase.from('order_items').delete().eq('id', item.id).eq('order_id', viewOrder.id);
      if (error) throw error;

      // Re-read the remaining items from the database so the totals never rely on stale React state.
      const { data: remaining, error: itemsError } = await supabase
        .from('order_items')
        .select('*')
        .eq('order_id', viewOrder.id)
        .order('created_at', { ascending: true });
      if (itemsError) throw itemsError;

      const updatedItems = [
        ...items.filter((current) => current.order_id !== viewOrder.id),
        ...(remaining || []),
      ];
      setItems(updatedItems);
      const subtotal = (remaining || []).reduce((sum, current) => sum + Number(current.price || 0) * Number(current.quantity || 0), 0);
      const discount = Math.min(subtotal, Math.max(0, Number(editDiscount || 0)));
      const delivery = editFreeDelivery ? 0 : Math.max(0, Number(editDeliveryCharge || 0));
      const grandTotal = Math.max(0, subtotal - discount + delivery);
      const advancePayment = Math.min(grandTotal, Math.max(0, Number(editAdvancePayment || 0)));
      const dueAfterAdvance = Math.max(0, grandTotal - advancePayment);
      const { data: savedOrder, error: totalError } = await supabase
        .from('orders')
        .update({ subtotal, discount, delivery_charge: delivery, grand_total: grandTotal, total: dueAfterAdvance, advance_payment: advancePayment, updated_at: new Date().toISOString() })
        .eq('id', viewOrder.id)
        .select('*')
        .single();
      if (totalError) throw totalError;

      const updatedOrder = { ...viewOrder, ...savedOrder, subtotal, discount, delivery_charge: delivery, grand_total: grandTotal, total: dueAfterAdvance, advance_payment: advancePayment };
      setViewOrder(updatedOrder);
      setOrders((prev) => prev.map((order) => order.id === updatedOrder.id ? updatedOrder : order));
      setEditItemDrafts(Object.fromEntries((remaining || []).map((current: OrderItem) => [current.id, { price: String(Number(current.price || 0)), quantity: String(Number(current.quantity || 1)) }])));
      setEditDiscount(String(discount));
      setEditDeliveryCharge(String(delivery));
      setEditAdvancePayment(String(advancePayment));
    } catch (err: any) { setError(err.message || 'Product removal failed.'); }
    finally { setSavingOrderEdit(false); }
  };

  const createManualOrder = async () => {
    const validItems = manualItems.map((item) => ({
      productId: item.productId,
      quantity: Math.max(1, Number(item.quantity || 1)),
    })).filter((item) => item.productId);

    if (!manualForm.name.trim() || !manualForm.phone.trim() || validItems.length === 0) {
      setError('Customer name, phone and at least one product are required.');
      return;
    }

    setManualSaving(true);
    setError('');

    try {
      const orderLines = validItems.map((item) => {
        const product = products.find((p) => p.id === item.productId);
        if (!product) throw new Error('One of the selected products could not be found.');
        const price = Number(product.sale_price ?? product.price ?? 0);
        return { product, productId: item.productId, quantity: item.quantity, price, lineTotal: price * item.quantity };
      });

      const subtotal = orderLines.reduce((sum, item) => sum + item.lineTotal, 0);
      const discount = Math.max(0, Number(manualForm.discount || 0));
      const delivery = manualForm.freeDelivery || !settings ? 0 : getDeliveryCharge(settings, manualForm.district, subtotal, manualForm.area);
      const grandTotal = Math.max(0, subtotal - discount + delivery);

      const { data: order, error: orderError } = await supabase.from('orders').insert({
        customer_name: manualForm.name.trim(),
        customer_phone: manualForm.phone.trim(),
        mobile: manualForm.phone.trim(),
        district: manualForm.district.trim() || null,
        area: manualForm.area.trim() || null,
        address: manualForm.address.trim() || null,
        order_note: manualForm.note.trim() || null,
        payment_method: 'COD',
        payment_status: 'Unpaid',
        status: 'Pending',
        subtotal,
        discount,
        delivery_charge: delivery,
        grand_total: grandTotal,
        total: grandTotal,
      }).select().single();

      if (orderError) throw orderError;

      const { data: insertedItems, error: itemError } = await supabase.from('order_items').insert(
        orderLines.map((item) => ({
          order_id: order.id,
          product_id: item.productId,
          product_name: item.product.name_en || item.product.name_bn || item.product.name || 'Product',
          price: item.price,
          quantity: item.quantity,
          image_url: item.product.image_url || null,
        }))
      ).select();

      if (itemError) throw itemError;

      setOrders((prev) => [order, ...prev]);
      setItems((prev) => [...(insertedItems || []), ...prev]);
      setShowManualOrder(false);
      setManualForm({ name:'', phone:'', district:'', area:'', address:'', note:'', discount:'0', freeDelivery:false });
      setManualItems([]);
    } catch (err:any) {
      setError(err.message || 'Manual order create failed.');
    } finally {
      setManualSaving(false);
    }
  };

  const addManualProduct = () => {
    setManualItems((current) => [...current, { productId: '', quantity: '1' }]);
  };

  const removeManualProduct = (index: number) => {
    setManualItems((current) => current.filter((_, i) => i !== index));
  };

  const updateManualProduct = (index: number, field: 'productId' | 'quantity', value: string) => {
    setManualItems((current) => current.map((item, i) => i === index ? { ...item, [field]: value } : item));
  };

  const cancelOrder = async (order: Order) => {
    if (order.status === 'Delivered') {
      setError('Delivered order cancel করা যাবে না।');
      return;
    }

    if (order.status === 'Cancelled') return;

    if (
      !window.confirm(
        `Order #${
          order.order_number || order.id?.slice(0, 8)
        } cancel করতে চান?`
      )
    ) {
      return;
    }

    await updateStatus(order, 'Cancelled');
  };

  /*
   * Payment status list
   * Existing database values + standard values
   */
  const paymentStatuses = useMemo(() => {
    const values = new Map<string, string>();

    ['Paid', 'Unpaid', 'Partial'].forEach((value) => {
      values.set(value.toLowerCase(), value);
    });

    orders.forEach((order) => {
      const raw = String(order.payment_status || '').trim();

      if (raw) {
        const key = raw.toLowerCase();

        if (!values.has(key)) {
          values.set(key, raw);
        }
      }
    });

    return Array.from(values.values());
  }, [orders]);

  /*
   * Filter orders
   */
  const filteredFailedCheckouts = useMemo(() => {
    const q = search.toLowerCase().trim();
    return failedCheckouts.filter((lead) => {
      const matchesSearch = !q || [lead.customer_name, lead.mobile, lead.email, lead.district, lead.area, lead.address]
        .some((value) => String(value || '').toLowerCase().includes(q));
      const created = new Date(lead.last_seen_at || lead.created_at || '');
      let matchesDate = true;
      if (dateFilter) {
        if (Number.isNaN(created.getTime())) matchesDate = false;
        else {
          const now = new Date();
          const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          let start: Date | null = null;
          let end: Date | null = null;
          if (dateFilter === 'today') { start = new Date(todayStart); end = new Date(todayStart); end.setDate(end.getDate() + 1); }
          if (dateFilter === 'yesterday') { end = new Date(todayStart); start = new Date(todayStart); start.setDate(start.getDate() - 1); }
          if (dateFilter === '7') { start = new Date(todayStart); start.setDate(start.getDate() - 6); end = new Date(todayStart); end.setDate(end.getDate() + 1); }
          if (dateFilter === '30') { start = new Date(todayStart); start.setDate(start.getDate() - 29); end = new Date(todayStart); end.setDate(end.getDate() + 1); }
          if (dateFilter === 'custom') {
            if (customFrom) start = new Date(`${customFrom}T00:00:00`);
            if (customTo) { end = new Date(`${customTo}T00:00:00`); end.setDate(end.getDate() + 1); }
          }
          if (start && created < start) matchesDate = false;
          if (end && created >= end) matchesDate = false;
        }
      }
      return matchesSearch && matchesDate;
    }).sort((a, b) => new Date(b.last_seen_at || b.created_at || 0).getTime() - new Date(a.last_seen_at || a.created_at || 0).getTime());
  }, [failedCheckouts, search, dateFilter, customFrom, customTo]);

  const filtered = useMemo(() => {
    return orders.filter((order) => {
      const q = search.toLowerCase().trim();

      const orderNumber = String(
        order.order_number || ''
      ).toLowerCase();

      const customerName = String(
        order.customer_name || ''
      ).toLowerCase();

      const phone = String(
        order.mobile || order.customer_phone || ''
      ).toLowerCase();

      const email = String(
        order.email || ''
      ).toLowerCase();

      const matchesSearch =
        !q ||
        orderNumber.includes(q) ||
        customerName.includes(q) ||
        phone.includes(q) ||
        email.includes(q);

      /*
       * Order status filter
       */
      const matchesStatus = statusFilter !== '__failed__' && (
        !statusFilter ||
        String(order.status || '').toLowerCase() === statusFilter.toLowerCase()
      );

      /*
       * Payment status filter
       */
      const matchesPayment =
        !paymentFilter ||
        String(order.payment_status || '')
          .trim()
          .toLowerCase() === paymentFilter.toLowerCase();

      /*
       * Date filter
       */
      let matchesDate = true;

      if (dateFilter) {
        const created = new Date(order.created_at);

        if (Number.isNaN(created.getTime())) {
          matchesDate = false;
        } else {
          const now = new Date();

          const todayStart = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate()
          );

          let start: Date | null = null;
          let end: Date | null = null;

          if (dateFilter === 'today') {
            start = new Date(todayStart);

            end = new Date(todayStart);
            end.setDate(end.getDate() + 1);
          }

          if (dateFilter === 'yesterday') {
            end = new Date(todayStart);

            start = new Date(todayStart);
            start.setDate(start.getDate() - 1);
          }

          if (dateFilter === '7') {
            start = new Date(todayStart);
            start.setDate(start.getDate() - 6);

            end = new Date(todayStart);
            end.setDate(end.getDate() + 1);
          }

          if (dateFilter === '30') {
            start = new Date(todayStart);
            start.setDate(start.getDate() - 29);

            end = new Date(todayStart);
            end.setDate(end.getDate() + 1);
          }

          if (dateFilter === 'custom') {
            if (customFrom) {
              start = new Date(`${customFrom}T00:00:00`);
            }

            if (customTo) {
              end = new Date(`${customTo}T00:00:00`);
              end.setDate(end.getDate() + 1);
            }

            if (
              start &&
              end &&
              start.getTime() > end.getTime()
            ) {
              matchesDate = false;
            }
          }

          if (start && created < start) {
            matchesDate = false;
          }

          if (end && created >= end) {
            matchesDate = false;
          }
        }
      }

      return (
        matchesSearch &&
        matchesStatus &&
        matchesPayment &&
        matchesDate
      );
    }).sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  }, [
    orders,
    search,
    statusFilter,
    paymentFilter,
    dateFilter,
    customFrom,
    customTo,
  ]);

  /*
   * Reset all filters
   */
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('');
    setPaymentFilter('');
    setDateFilter('');
    setCustomFrom('');
    setCustomTo('');
  };

  const itemsForOrder = (orderId: string) =>
    items.filter((item) => item.order_id === orderId);

  // Map legacy records to Pending; "Order Placed" is no longer a valid status.
  const normalizeOrderStatus = (status: unknown) =>
    String(status || 'Pending') === 'Order Placed' ? 'Pending' : String(status || 'Pending');

  const selectedOrders = orders.filter((order) => selectedOrderIds.includes(order.id));

  const handleBulkStatusChange = async () => {
    if (!selectedOrders.length || bulkBusy) return;
    setBulkBusy(true);
    setBulkMessage('');
    try {
      for (const order of selectedOrders) await updateStatus(order, bulkStatus);
      setSelectedOrderIds([]);
      setBulkMessage(`Status update completed for ${selectedOrders.length} order(s).`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkCourierSubmit = async () => {
    if (!selectedOrders.length || bulkBusy) return;
    setBulkBusy(true);
    setBulkMessage('');
    let succeeded = 0;
    const failed: string[] = [];
    try {
      for (const order of selectedOrders) {
        try {
          const { data, error } = await supabase.functions.invoke('integrations', {
            body: { action: 'create_pathao_order', order_id: order.id },
          });
          if (error) throw error;
          if (data?.success === false && !data?.skipped) throw new Error(data.message || 'Courier submission failed');
          if (data?.skipped) failed.push(`#${displayOrderNumber(order)}: Pathao is not enabled`);
          else succeeded += 1;
        } catch (err: any) {
          failed.push(`#${displayOrderNumber(order)}: ${err?.message || 'Failed'}`);
        }
      }
      setBulkMessage(`Pathao submitted: ${succeeded}; failed/skipped: ${failed.length}.${failed.length ? ' ' + failed.slice(0, 3).join('; ') : ''}`);
      if (!failed.length) setSelectedOrderIds([]);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkInvoicePrint = () => {
    if (!selectedOrders.length) return;
    // Open one tab synchronously from the click to avoid popup blockers,
    // then render all selected invoices in one print-ready document.
    const invoiceUrl = `/invoice?order_ids=${selectedOrders.map((order) => encodeURIComponent(order.id)).join(',')}`;
    const invoiceWindow = window.open(invoiceUrl, '_blank');
    if (!invoiceWindow) {
      setBulkMessage('Browser popup blocked the invoice page. Please allow pop-ups for this website and try again.');
      return;
    }
    setBulkMessage(`Opened one print-ready page with ${selectedOrders.length} invoices. Click “সব Invoice একসাথে Print” to print them together.`);
  };

  // Only the newer order is marked as duplicate when an older order
  // with the same mobile number is still active (not Delivered/Cancelled).
  const duplicateOrderIds = useMemo(() => {
    const ids = new Set<string>();

    orders.forEach((order) => {
      const mobile = String(order.mobile || order.customer_phone || '')
        .replace(/\s/g, '')
        .trim();

      if (!mobile || order.status === 'Delivered' || order.status === 'Cancelled') return;

      const hasOlderActiveOrder = orders.some((older) => {
        const olderMobile = String(older.mobile || older.customer_phone || '')
          .replace(/\s/g, '')
          .trim();

        return (
          older.id !== order.id &&
          olderMobile === mobile &&
          older.status !== 'Delivered' &&
          older.status !== 'Cancelled' &&
          new Date(older.created_at).getTime() < new Date(order.created_at).getTime()
        );
      });

      if (hasOlderActiveOrder) ids.add(order.id);
    });

    return ids;
  }, [orders]);

  if (loading) {
    return <LoadingBox />;
  }

  return (
    <div>
      <PageHeader
        title="Orders"
        description={`${orders.length} total orders`}
        action={
          <div className="flex gap-2">
            <button
              onClick={() => setShowManualOrder(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
            >
              <Plus className="h-4 w-4" />
              Manual Order
            </button>
            <button
              onClick={load}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <RefreshCw className="h-4 w-4" />
              Refresh
            </button>
          </div>
        }
      />

      <ErrorBox error={error} retry={load} />

      <div className="mb-5 rounded-xl border border-gray-200 bg-white p-4">
        <div className="grid gap-3 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order ID, customer, phone, email..."
              className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-gray-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setSelectedOrderIds([]); }}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-gray-500"
          >
            <option value="">All Status</option>
            <option value="__failed__">Failed Orders</option>
            {ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>

          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-gray-500"
          >
            <option value="">All Payment</option>
            {paymentStatuses.map((status) => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>

          <select
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              if (e.target.value !== 'custom') {
                setCustomFrom('');
                setCustomTo('');
              }
            }}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-gray-500"
          >
            <option value="">All Dates</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="custom">Custom Range (From–To)</option>
          </select>
        </div>

        {dateFilter === 'custom' && (
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">From Date</label>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">To Date</label>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-500"
              />
            </div>
            <div className="flex items-end">
              <button
                onClick={resetFilters}
                className="w-full rounded-lg border border-gray-300 bg-gray-50 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100"
              >
                Reset Filters
              </button>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-gray-600">
            Showing <span className="font-semibold text-gray-900">{filtered.length}</span> of{' '}
            <span className="font-semibold text-gray-900">{orders.length}</span> orders
          </div>
          {dateFilter !== 'custom' && (
            <button
              onClick={resetFilters}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {selectedOrderIds.length > 0 && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-primary/20 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-gray-900">{selectedOrderIds.length} order(s) selected</p>
            <button onClick={() => setSelectedOrderIds([])} className="text-xs font-medium text-gray-600 underline">Clear selection</button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <select value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
              {ORDER_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
            <button onClick={handleBulkStatusChange} disabled={bulkBusy} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{bulkBusy ? 'Working...' : 'Change Status'}</button>
            <button onClick={handleBulkCourierSubmit} disabled={bulkBusy} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 disabled:opacity-50">{bulkBusy ? 'Working...' : 'Submit to Pathao'}</button>
            <button onClick={handleBulkInvoicePrint} disabled={bulkBusy} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 disabled:opacity-50">Open / Print Invoices</button>
          </div>
          {bulkMessage && <p className="text-xs text-gray-600">{bulkMessage}</p>}
        </div>
      )}

      <div className="space-y-2">
        {statusFilter !== '__failed__' && <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-[#f7f5ed] px-3 py-2.5">
          <input
            type="checkbox"
            aria-label="Select all visible orders"
            checked={filtered.length > 0 && filtered.every((order) => selectedOrderIds.includes(order.id))}
            onChange={(e) => setSelectedOrderIds((prev) => e.target.checked
              ? Array.from(new Set([...prev, ...filtered.map((order) => order.id)]))
              : prev.filter((id) => !filtered.some((order) => order.id === id)))}
            className="h-4 w-4 rounded border-gray-300"
          />
          <h3 className="text-sm font-bold text-gray-800">{statusFilter === '__failed__' ? 'Failed Orders · Checkout not completed' : 'All Orders · Sorted by creation time (newest first)'}</h3>
          <span className="ml-auto rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-gray-700">{statusFilter === '__failed__' ? filteredFailedCheckouts.length : filtered.length} {statusFilter === '__failed__' ? 'failed checkouts' : 'orders'}</span>
        </div>}
        {statusFilter === '__failed__' ? filteredFailedCheckouts.map((lead) => (
          <div key={lead.session_id || lead.mobile || lead.created_at} className="rounded-lg border border-amber-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Failed checkout</span>
                <h4 className="mt-2 font-semibold text-gray-900">{lead.customer_name || 'Name not provided'}</h4>
                <p className="text-sm text-gray-600">{lead.mobile || 'Phone not provided'}{lead.email ? ` · ${lead.email}` : ''}</p>
                <p className="mt-1 text-xs text-gray-500">{[lead.area, lead.district].filter(Boolean).join(', ') || 'Location not provided'}</p>
                {lead.address && <p className="mt-2 text-sm text-gray-700"><strong>Address:</strong> {lead.address}</p>}
                <p className="mt-2 text-xs text-gray-500">Last activity: {dateTime(lead.last_seen_at || lead.created_at)}</p>
              </div>
            </div>
          </div>
        )) : filtered.map((order) => {
          const orderItems = itemsForOrder(order.id);
          const normalizedStatus = normalizeOrderStatus(order.status);
          const knownStatuses = ORDER_STATUSES;

          return (
            <div
              key={order.id}
              className={`overflow-hidden rounded-lg border shadow-sm ${duplicateOrderIds.has(order.id) ? 'border-red-300 bg-red-50/40' : 'border-gray-200 bg-white'}`}
            >
              <div className="px-3 py-2.5">
                <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
                  <div className="flex items-center gap-2 xl:pr-1">
                    <input
                      type="checkbox"
                      aria-label={`Select order #${displayOrderNumber(order)}`}
                      checked={selectedOrderIds.includes(order.id)}
                      onChange={(e) => setSelectedOrderIds((prev) => e.target.checked ? [...prev, order.id] : prev.filter((id) => id !== order.id))}
                      className="h-4 w-4 rounded border-gray-300"
                    />
                  </div>
                  <div className="min-w-0 xl:w-[20%]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <h3 className={`text-sm font-semibold ${duplicateOrderIds.has(order.id) ? 'text-red-700' : 'text-gray-900'}`}>
                          #{displayOrderNumber(order)}
                        </h3>
                        <button
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(buildOrderCopyText(order, orderItems));
                            } catch {
                              setError('Order info copy করা যায়নি।');
                            }
                          }}
                          title="Copy order info"
                          aria-label="Copy order info"
                          className="inline-flex items-center justify-center rounded-md p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <StatusBadge status={normalizedStatus} />
                      {duplicateOrderIds.has(order.id) && (
                        <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                          DUPLICATE
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500">{dateTime(order.created_at)}</p>
                  </div>

                  <div className="min-w-0 xl:w-[22%]">
                    <p className="truncate text-sm font-medium text-gray-900">{order.customer_name || '—'}</p>
                    <p className="text-xs text-gray-600">{order.mobile || order.customer_phone || '—'}</p>
                    {(() => { const notes = Array.isArray(order.internal_order_notes) ? order.internal_order_notes : []; const latest = notes.length ? notes[notes.length - 1] : (order.admin_note ? { text: order.admin_note } : null); return latest?.text ? <div className="mt-1 rounded-md bg-amber-50 px-2 py-1.5" title={latest.text}><p className="line-clamp-2 text-[11px] text-amber-900">Internal note: {latest.text}</p><p className="mt-0.5 text-[10px] text-amber-700">{latest.author || ''}{latest.role ? ' · ' + latest.role : ''}{latest.created_at ? ' · ' + dateTime(latest.created_at) : ''}</p></div> : null; })()}
                  </div>

                  <div className="xl:w-[13%]">
                    <p className="text-sm font-bold text-gray-900">Due: {formatPrice(Math.max(0, Number(order.grand_total ?? order.total ?? 0) - Number(order.advance_payment || 0)))}</p>
                    <p className="text-[11px] font-medium text-emerald-700">Paid: {formatPrice(Number(order.advance_payment || 0))}</p>
                    <p className="text-[11px] text-gray-500">{order.payment_method || 'COD'}</p>
                  </div>

                  <div className="xl:w-[17%]">
                    <select
                      value={normalizedStatus}
                      disabled={updating === order.id}
                      onChange={(e) => updateStatus(order, e.target.value)}
                      className="w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-gray-500 disabled:bg-gray-100"
                    >
                      {knownStatuses.map((status) => (
                        <option key={status} value={status}>{status}</option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap gap-1.5 xl:ml-auto xl:w-auto">
                    <button
                      onClick={() => openOrderEditor(order)}
                      className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </button>

                    <Link
                      to={`/invoice?order_id=${encodeURIComponent(order.id)}`}
                      target="_blank"
                      className="inline-flex items-center gap-1 rounded-md border border-primary/20 bg-primary/5 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10"
                    >
                      Invoice
                    </Link>

                    {order.status !== 'Cancelled' && order.status !== 'Delivered' && (
                      <button
                        onClick={() => cancelOrder(order)}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    )}
                    <button onClick={() => deleteOrder(order)} disabled={updating === order.id} className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" />Delete</button>
                  </div>
                </div>
              </div>
            </div>
          );

        })}
      </div>

      {(statusFilter === '__failed__' ? filteredFailedCheckouts.length === 0 : filtered.length === 0) && (
        <EmptyState text={statusFilter === '__failed__' ? 'No failed checkout leads found.' : 'No orders found. Try changing your search or filters.'} />
      )}

      {showManualOrder && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4" onClick={() => setShowManualOrder(false)}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-5 flex items-center justify-between"><h3 className="text-lg font-bold">Create Manual Order</h3><button onClick={() => setShowManualOrder(false)}><X className="h-5 w-5" /></button></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Customer Name" value={manualForm.name} onChange={(v) => setManualForm((f) => ({...f,name:v}))} required />
              <Input label="Phone" value={manualForm.phone} onChange={(v) => setManualForm((f) => ({...f,phone:v}))} required />
              <div>
                <label className="block text-sm font-medium mb-1.5">District</label>
                <select
                  required
                  value={manualForm.district}
                  disabled={locationLoading}
                  onChange={(e) => setManualForm((f) => ({...f, district:e.target.value, area:''}))}
                  className="w-full rounded-lg border px-3 py-2.5 text-sm"
                >
                  <option value="">Select District</option>
                  {districts.map((d) => <option key={d.id} value={d.bn_name}>{d.bn_name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Thana / Upazila</label>
                <select
                  required
                  value={manualForm.area}
                  disabled={locationLoading || !manualForm.district || thanas.length === 0}
                  onChange={(e) => setManualForm((f) => ({...f, area:e.target.value}))}
                  className="w-full rounded-lg border px-3 py-2.5 text-sm"
                >
                  <option value="">{locationLoading ? 'Loading locations...' : 'Select Thana / Upazila'}</option>
                  {thanas.map((t) => <option key={t.id} value={t.bn_name}>{t.bn_name}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2"><Input label="Address" value={manualForm.address} onChange={(v) => setManualForm((f) => ({...f,address:v}))} /></div>
              <div className="sm:col-span-2"><Input label="Order Note" value={manualForm.note} onChange={(v) => setManualForm((f) => ({...f,note:v}))} /></div>
              <div className="sm:col-span-2 rounded-xl border bg-gray-50 p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div><h4 className="font-semibold text-gray-900">Products</h4><p className="text-xs text-gray-500">একাধিক product একসাথে যোগ করতে পারবে।</p></div>
                  <button type="button" onClick={addManualProduct} disabled={products.length === 0} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-white hover:bg-primary-dark disabled:opacity-50"><Plus className="h-3.5 w-3.5" />Add Product</button>
                </div>
                {manualItems.length === 0 ? (
                  <div className="rounded-lg border border-dashed bg-white px-4 py-6 text-center text-sm text-gray-500">No product added yet. Click “Add Product”.</div>
                ) : (
                  <div className="space-y-2">
                    {manualItems.map((item,index) => {
                      const product=products.find((p)=>p.id===item.productId);
                      const lineTotal=Number(product?.sale_price ?? product?.price ?? 0)*Math.max(1,Number(item.quantity||1));
                      return <div key={index} className="grid gap-2 rounded-lg border bg-white p-2 sm:grid-cols-[1fr_90px_auto] sm:items-center">
                        <select value={item.productId} onChange={(e)=>updateManualProduct(index,'productId',e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm">
                          <option value="">Select Product</option>
                          {products.map((p)=><option key={p.id} value={p.id}>{p.name_en||p.name_bn||p.name}</option>)}
                        </select>
                        <input type="number" min="1" value={item.quantity} onChange={(e)=>updateManualProduct(index,'quantity',e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" aria-label="Quantity" />
                        <div className="flex items-center justify-between gap-2 sm:justify-end"><span className="text-sm font-semibold">{money(lineTotal)}</span><button type="button" onClick={()=>removeManualProduct(index)} className="rounded-lg p-2 text-red-600 hover:bg-red-50" title="Remove product" aria-label="Remove product"><Trash2 className="h-4 w-4" /></button></div>
                      </div>;
                    })}
                  </div>
                )}
              </div>
              <Input label="Discount" type="number" value={manualForm.discount} onChange={(v) => setManualForm((f) => ({...f,discount:v}))} />
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-sm pb-2">
                  <input type="checkbox" checked={manualForm.freeDelivery} onChange={(e) => setManualForm((f) => ({...f,freeDelivery:e.target.checked}))} />
                  Free delivery
                </label>
              </div>
              <div className="sm:col-span-2 rounded-lg bg-primary/5 border border-primary/10 px-3 py-2 text-sm">
                Delivery Charge: <strong>{money(
  manualForm.freeDelivery || !settings
    ? 0
    : getDeliveryCharge(
        settings,
        manualForm.district,
        manualItems.reduce((sum, item) => {
          const product = products.find((p: any) => p.id === item.productId);
          const price = Number(product?.sale_price ?? product?.price ?? 0);
          const quantity = Math.max(1, Number(item.quantity || 1));
          return sum + price * quantity;
        }, 0),
        manualForm.area
      )
)}</strong>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2"><button onClick={() => setShowManualOrder(false)} className="rounded-lg border px-4 py-2 text-sm">Cancel</button><button onClick={createManualOrder} disabled={manualSaving} className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white disabled:opacity-50">{manualSaving ? 'Creating...' : 'Create Order'}</button></div>
          </div>
        </div>
      )}

      {viewOrder && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
          onClick={() => setViewOrder(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-5 py-4">
              <div>
                <h3 className="text-lg font-bold">
                  Order #{displayOrderNumber(viewOrder)}
                </h3>
                <p className="text-xs text-gray-500">{dateTime(viewOrder.created_at)}</p>
              </div>
              <button
                onClick={() => setViewOrder(null)}
                className="rounded-lg p-2 hover:bg-gray-100"
                aria-label="Close order view"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <div className="sm:col-span-2 rounded-xl border bg-white p-4">
                <div className="mb-3 flex items-center justify-between gap-3"><h4 className="font-semibold">Customer & Delivery Details</h4><span className="text-xs text-gray-500">Editable by admin</span></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-gray-600">Customer Name *<input value={editCustomerForm.customer_name || ''} onChange={(e) => setEditCustomerForm((v: any) => ({ ...v, customer_name: e.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm" required /></label>
                  <label className="text-xs font-medium text-gray-600">Mobile Number *<input value={editCustomerForm.mobile || ''} onChange={(e) => setEditCustomerForm((v: any) => ({ ...v, mobile: e.target.value.replace(/[^0-9+]/g, '').slice(0, 16) }))} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm" required /></label>
                  <label className="text-xs font-medium text-gray-600">Alternative Mobile<input value={editCustomerForm.alt_phone || ''} onChange={(e) => setEditCustomerForm((v: any) => ({ ...v, alt_phone: e.target.value.replace(/[^0-9+]/g, '').slice(0, 16) }))} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm" /></label>
                  <label className="text-xs font-medium text-gray-600">Email<input type="email" value={editCustomerForm.email || ''} onChange={(e) => setEditCustomerForm((v: any) => ({ ...v, email: e.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm" /></label>
                  <label className="text-xs font-medium text-gray-600">District<input value={editCustomerForm.district || ''} onChange={(e) => setEditCustomerForm((v: any) => ({ ...v, district: e.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm" /></label>
                  <label className="text-xs font-medium text-gray-600">Thana / Upazila<input value={editCustomerForm.area || ''} onChange={(e) => setEditCustomerForm((v: any) => ({ ...v, area: e.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm" /></label>
                  <label className="text-xs font-medium text-gray-600 sm:col-span-2">Full Delivery Address<textarea rows={2} value={editCustomerForm.address || ''} onChange={(e) => setEditCustomerForm((v: any) => ({ ...v, address: e.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm" /></label>
                  <label className="text-xs font-medium text-gray-600 sm:col-span-2">Customer Order Note<textarea rows={2} value={editCustomerForm.order_note || ''} onChange={(e) => setEditCustomerForm((v: any) => ({ ...v, order_note: e.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm" /></label>
                  <div className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2"><label className="text-xs font-semibold text-amber-900">Internal Order Notes (Admin only)</label><span className="text-[11px] text-amber-800">{internalOrderNotes.length} note(s)</span></div>
                    {internalOrderNotes.length > 0 && <div className="mb-3 max-h-44 space-y-2 overflow-y-auto">{[...internalOrderNotes].reverse().map((note: any, index: number) => <div key={`${note.created_at || 'note'}-${index}`} className="rounded-md border border-amber-100 bg-white p-2.5"><div className="mb-1 flex flex-wrap items-center justify-between gap-1"><span className="text-[11px] font-semibold text-amber-900">{note.role || 'Staff'} · {note.author || 'Previous staff'}</span><div className="flex items-center gap-2"><span className="text-[10px] text-gray-500">{note.created_at ? dateTime(note.created_at) : 'Time unavailable'}</span>{isAdmin && <button type="button" onClick={() => deleteInternalOrderNote(index)} disabled={savingOrderEdit} className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[10px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50" title="Delete note"><Trash2 className="h-3 w-3" /> Delete</button>}</div></div><p className="whitespace-pre-wrap text-sm text-gray-800">{note.text}</p></div>)}</div>}
                    <textarea rows={2} value={internalNoteDraft} onChange={(e) => setInternalNoteDraft(e.target.value)} placeholder="Write a new internal note..." className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm" />
                    <div className="mt-2 flex justify-end"><button type="button" onClick={addInternalOrderNote} disabled={savingOrderEdit || !internalNoteDraft.trim()} className="rounded-lg bg-amber-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{savingOrderEdit ? 'Saving...' : 'Add Note'}</button></div>
                  </div>
                </div>
              </div>
              <div className="sm:col-span-2 rounded-xl border bg-white p-4">
                <h4 className="mb-3 font-semibold">Order Status & Payment</h4>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-xs font-medium text-gray-600">Order Status<select value={editStatus} onChange={(e) => setEditStatus(e.target.value)} className="mt-1 w-full rounded-lg border bg-white px-3 py-2.5 text-sm">{ORDER_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
                  <label className="text-xs font-medium text-gray-600">Payment Method<input value={editCustomerForm.payment_method || ''} onChange={(e) => setEditCustomerForm((v: any) => ({ ...v, payment_method: e.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm" /></label>
                  <label className="text-xs font-medium text-gray-600">Payment Status<select value={editCustomerForm.payment_status || 'Unpaid'} onChange={(e) => setEditCustomerForm((v: any) => ({ ...v, payment_status: e.target.value }))} className="mt-1 w-full rounded-lg border bg-white px-3 py-2.5 text-sm">{[...new Set(['Unpaid', 'Partial', 'Paid', String(editCustomerForm.payment_status || '')].filter(Boolean))].map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
                </div>
              </div>
              <div className="sm:col-span-2 rounded-xl border bg-gray-50 p-4">
                <h4 className="mb-3 font-semibold">Price, Delivery & Advance</h4>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="text-xs text-gray-600">Discount (৳)<input type="number" min="0" value={editDiscount} onChange={(e) => setEditDiscount(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" /></label>
                  <label className="text-xs text-gray-600">Delivery Charge (৳)<input type="number" min="0" value={editDeliveryCharge} disabled={editFreeDelivery} onChange={(e) => setEditDeliveryCharge(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm disabled:bg-gray-100" /></label>
                  <label className="flex items-center gap-2 pt-5 text-sm"><input type="checkbox" checked={editFreeDelivery} onChange={(e) => { setEditFreeDelivery(e.target.checked); if (e.target.checked) setEditDeliveryCharge('0'); }} /> Free delivery</label>
                  <label className="text-xs text-gray-600">Advance Payment (৳)<input type="number" min="0" value={editAdvancePayment} onChange={(e) => setEditAdvancePayment(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" /></label>
                  <div><p className="text-xs text-gray-500">Due After Advance</p><p className="mt-1 text-lg font-bold">{money(Math.max(0, itemsForOrder(viewOrder.id).reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0) - Math.max(0, Number(editDiscount || 0)) + (editFreeDelivery ? 0 : Math.max(0, Number(editDeliveryCharge || 0))) - Number(editAdvancePayment || 0)))}</p></div>
                  <div><p className="text-xs text-gray-500">Estimated Total</p><p className="mt-1 text-lg font-bold">{money(Math.max(0, itemsForOrder(viewOrder.id).reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0) - Math.max(0, Number(editDiscount || 0)) + (editFreeDelivery ? 0 : Math.max(0, Number(editDeliveryCharge || 0)))))}</p></div>
                </div>
                <div className="mt-4 flex justify-end"><button onClick={saveOrderEdits} disabled={savingOrderEdit} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-50"><Save className="h-4 w-4" />{savingOrderEdit ? 'Saving...' : 'Save All Order Changes'}</button></div>
              </div>
              <div className="sm:col-span-2">
                <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <h4 className="font-semibold">Order Items ({itemsForOrder(viewOrder.id).length})</h4>
                  {true && (
                    <div className="flex gap-2">
                      <select value={editAddingProduct} onChange={(e) => setEditAddingProduct(e.target.value)} className="rounded-lg border px-2 py-1.5 text-xs">
                        <option value="">Add product...</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name_en || p.name_bn || p.name}</option>)}
                      </select>
                      <input value={editAddingQty} onChange={(e) => setEditAddingQty(e.target.value)} type="number" min="1" className="w-16 rounded-lg border px-2 py-1.5 text-xs" />
                      <button onClick={addProductToOrder} disabled={!editAddingProduct || savingOrderEdit} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">Add</button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {itemsForOrder(viewOrder.id).length === 0 ? (
                    <p className="text-sm text-gray-500">No items found for this order.</p>
                  ) : (
                    itemsForOrder(viewOrder.id).map((item) => {
                      const draft = editItemDrafts[item.id] || { price: String(Number(item.price || 0)), quantity: String(Number(item.quantity || 1)) };
                      return (
                        <div key={item.id} className="flex flex-col gap-3 rounded-lg border bg-gray-50 p-3 sm:flex-row sm:items-center">
                          {item.image_url ? <img src={item.image_url} alt={item.product_name || 'Product'} className="h-12 w-12 rounded-lg object-cover" /> : <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-gray-200 text-[10px] text-gray-500">No Image</div>}
                          <div className="min-w-0 flex-1"><p className="text-sm font-medium">{item.product_name}</p><p className="text-xs text-gray-500">Line total: {money(Number(draft.price || 0) * Number(draft.quantity || 0))}</p></div>
                          <label className="text-xs text-gray-600">Unit Price<input type="number" min="0" value={draft.price} onChange={(e) => setEditItemDrafts((prev) => ({ ...prev, [item.id]: { ...draft, price: e.target.value } }))} className="mt-1 w-24 rounded-lg border px-2 py-1.5 text-sm" /></label>
                          <label className="text-xs text-gray-600">Qty<input type="number" min="1" step="1" value={draft.quantity} onChange={(e) => setEditItemDrafts((prev) => ({ ...prev, [item.id]: { ...draft, quantity: e.target.value } }))} className="mt-1 w-20 rounded-lg border px-2 py-1.5 text-sm" /></label>
                          <div className="flex gap-2"><button onClick={() => saveOrderItemDraft(item)} disabled={savingOrderEdit} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-white disabled:opacity-50"><Save className="h-3.5 w-3.5" />Save</button><button onClick={() => removeProductFromOrder(item)} disabled={savingOrderEdit} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" />Delete</button></div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================
   CUSTOMERS
========================================================= */

function CustomersView() {
  const [orders, setOrders] =
    useState<Order[]>([]);

  const [newsletterCount, setNewsletterCount] =
    useState(0);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState('');

  const [search, setSearch] =
    useState('');

  const load = async () => {
    setLoading(true);
    setError('');

    try {
      const [
        { data: ordersData, error: ordersError },
        { data: newsletterData, error: newsletterError },
      ] = await Promise.all([
        supabase
          .from('orders')
          .select('*')
          .order('created_at', {
            ascending: false,
          }),

        supabase
          .from('newsletter')
          .select('id'),
      ]);

      if (ordersError) throw ordersError;
      if (newsletterError)
        throw newsletterError;

      setOrders(ordersData || []);
      setNewsletterCount(
        newsletterData?.length || 0
      );
    } catch (err: any) {
      setError(
        err.message ||
          'Customers load failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const customers = useMemo(() => {
    const map = new Map<string, any>();

    orders.forEach((order) => {
      const key =
        customerKey(order);

      const existing =
        map.get(key);

      const amount = Number(
        order.grand_total ??
          order.total ??
          0
      );

      if (!existing) {
        map.set(key, {
          key,
          name:
            order.customer_name ||
            '-',
          mobile:
            order.mobile ||
            order.customer_phone ||
            '-',
          altPhone:
            order.alt_phone || '-',
          email:
            order.email || '-',
          district:
            order.district || '-',
          area:
            order.area || '-',
          address:
            order.address || '-',
          orders: 1,
          delivered:
            order.status ===
            'Delivered'
              ? 1
              : 0,
          cancelled:
            order.status ===
            'Cancelled'
              ? 1
              : 0,
          spending:
            order.status ===
            'Delivered'
              ? amount
              : 0,
          orderValue:
            order.status !==
            'Cancelled'
              ? amount
              : 0,
          lastOrder:
            order.created_at,
        });

        return;
      }

      existing.orders += 1;

      if (
        order.status ===
        'Delivered'
      ) {
        existing.delivered += 1;
        existing.spending += amount;
      }

      if (
        order.status ===
        'Cancelled'
      ) {
        existing.cancelled += 1;
      }

      if (
        order.status !==
        'Cancelled'
      ) {
        existing.orderValue += amount;
      }

      if (
        new Date(
          order.created_at || 0
        ) >
        new Date(
          existing.lastOrder || 0
        )
      ) {
        existing.lastOrder =
          order.created_at;

        existing.district =
          order.district ||
          existing.district;

        existing.area =
          order.area ||
          existing.area;

        existing.address =
          order.address ||
          existing.address;

        existing.email =
          order.email ||
          existing.email;

        existing.altPhone =
          order.alt_phone ||
          existing.altPhone;
      }
    });

    return Array.from(
      map.values()
    ).sort(
      (a, b) =>
        new Date(
          b.lastOrder || 0
        ).getTime() -
        new Date(
          a.lastOrder || 0
        ).getTime()
    );
  }, [orders]);

  const filtered =
    customers.filter(
      (customer) => {
        const q = search
          .toLowerCase()
          .trim();

        return (
          !q ||
          String(
            customer.name
          )
            .toLowerCase()
            .includes(q) ||
          String(
            customer.mobile
          )
            .toLowerCase()
            .includes(q) ||
          String(
            customer.email
          )
            .toLowerCase()
            .includes(q) ||
          String(
            customer.address
          )
            .toLowerCase()
            .includes(q)
        );
      }
    );

  if (loading) return <LoadingBox />;

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Customers are generated from actual orders"
        action={
          <button
            onClick={load}
            className="px-4 py-2 rounded-lg border bg-white flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        }
      />

      <ErrorBox error={error} retry={load} />

      <div className="grid sm:grid-cols-3 gap-4 mb-5">
        <StatCard
          title="Actual Customers"
          value={customers.length}
          icon={Users}
        />

        <StatCard
          title="Newsletter Subscribers"
          value={newsletterCount}
          icon={Tag}
        />

        <StatCard
          title="Total Orders"
          value={orders.length}
          icon={ShoppingBag}
        />
      </div>

      <div className="bg-white rounded-xl border p-4 mb-5">
        <div className="relative max-w-xl">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />

          <input
            value={search}
            onChange={(e) =>
              setSearch(
                e.target.value
              )
            }
            placeholder="Search customer, phone, email..."
            className="w-full border border-gray-300 rounded-lg pl-9 pr-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b">
                <th className="text-left px-4 py-3">
                  Customer
                </th>

                <th className="text-left px-4 py-3">
                  Contact
                </th>

                <th className="text-left px-4 py-3">
                  Orders
                </th>

                <th className="text-left px-4 py-3">
                  Delivered
                </th>

                <th className="text-left px-4 py-3">
                  Spent
                </th>

                <th className="text-left px-4 py-3">
                  Last Order
                </th>
              </tr>
            </thead>

            <tbody>
              {filtered.map(
                (customer) => (
                  <tr
                    key={customer.key}
                    className="border-b last:border-0"
                  >
                    <td className="px-4 py-4">
                      <div className="font-semibold">
                        {customer.name}
                      </div>

                      <div className="text-xs text-gray-500">
                        {customer.district !==
                        '-'
                          ? `${customer.district}${
                              customer.area !==
                              '-'
                                ? `, ${customer.area}`
                                : ''
                            }`
                          : '-'}
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      <div>
                        {customer.mobile}
                      </div>

                      {customer.email !==
                        '-' && (
                        <div className="text-xs text-gray-500">
                          {
                            customer.email
                          }
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      {customer.orders}
                    </td>

                    <td className="px-4 py-4 text-green-600">
                      {customer.delivered}
                    </td>

                    <td className="px-4 py-4 font-semibold">
                      {money(
                        customer.spending
                      )}
                    </td>

                    <td className="px-4 py-4 text-gray-500">
                      {dateOnly(
                        customer.lastOrder
                      )}
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>

        {filtered.length ===
          0 && (
          <EmptyState text="No customers found." />
        )}
      </div>
    </div>
  );
}

/* =========================================================
   REVIEWS
========================================================= */

function ReviewsView() {
  const [reviews, setReviews] =
    useState<Review[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [reviewDetails, setReviewDetails] = useState<any[]>([]);
  const [selectedReview, setSelectedReview] = useState<Review | null>(null);
  const [uploadingMediaReview, setUploadingMediaReview] = useState<string | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState('');

  const load = async () => {
    setLoading(true);
    setError('');

    try {
      const [
        { data, error },
        { data: orderData, error: orderError },
        { data: detailsData, error: detailsError },
      ] = await Promise.all([
        supabase
          .from('reviews')
          .select('*, product:products(name_bn,name_en)')
          .order('created_at', { ascending: false }),
        supabase
          .from('orders')
          .select('id,order_number,customer_name,mobile,alt_phone,email,district,area,address,status,grand_total,total,created_at')
          .order('created_at', { ascending: false }),
        supabase.from('review_customer_details').select('review_id,customer_phone,created_at'),
      ]);

      if (error) throw error;
      if (orderError) throw orderError;
      if (detailsError) throw detailsError;

      setReviews(data || []);
      setOrders(orderData || []);
      setReviewDetails(detailsData || []);
    } catch (err: any) {
      setError(
        err.message ||
          'Reviews load failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleApproval = async (
    review: Review
  ) => {
    try {
      const { error } =
        await supabase
          .from('reviews')
          .update({
            is_approved:
              !review.is_approved,
          })
          .eq('id', review.id);

      if (error) throw error;

      setReviews((prev) =>
        prev.map((item) =>
          item.id === review.id
            ? {
                ...item,
                is_approved:
                  !review.is_approved,
              }
            : item
        )
      );
    } catch (err: any) {
      setError(
        err.message ||
          'Review approval update failed.'
      );
    }
  };

  const deleteReview = async (
    id: string
  ) => {
    if (
      !window.confirm(
        'Review delete করতে চান?'
      )
    ) {
      return;
    }

    try {
      const { error } =
        await supabase
          .from('reviews')
          .delete()
          .eq('id', id);

      if (error) throw error;

      setReviews((prev) =>
        prev.filter(
          (review) =>
            review.id !== id
        )
      );
    } catch (err: any) {
      setError(
        err.message ||
          'Review delete failed.'
      );
    }
  };

  const addReviewMedia = async (review: Review, fileList: FileList | null) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const current = Array.isArray(review.media_urls) ? review.media_urls : [];
    if (current.length + files.length > 50) {
      setError('একটি রিভিউতে সর্বোচ্চ ৫০টি ছবি/ভিডিও রাখা যাবে।');
      return;
    }
    const allowed = ['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'];
    if (files.some(file => !allowed.includes(file.type) || file.size > 30 * 1024 * 1024)) {
      setError('JPG, PNG, WEBP, GIF, MP4, WEBM বা MOV দিন; প্রতিটি ফাইল ৩০ MB-এর মধ্যে হতে হবে।');
      return;
    }
    setUploadingMediaReview(review.id);
    setError('');
    try {
      const urls = [...current];
      for (const file of files) {
        const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(-90) || 'review-media';
        const path = `admin/${review.id}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from('review-media').upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;
        urls.push(supabase.storage.from('review-media').getPublicUrl(path).data.publicUrl);
      }
      const { error: updateError } = await supabase.from('reviews').update({ media_urls: urls }).eq('id', review.id);
      if (updateError) throw updateError;
      setReviews(prev => prev.map(item => item.id === review.id ? { ...item, media_urls: urls } : item));
    } catch (err: any) {
      setError(err.message || 'ছবি/ভিডিও আপলোড করা যায়নি।');
    } finally {
      setUploadingMediaReview(null);
    }
  };

  const removeReviewMedia = async (review: Review, url: string) => {
    const urls = (Array.isArray(review.media_urls) ? review.media_urls : []).filter((item: string) => item !== url);
    try {
      const { error: updateError } = await supabase.from('reviews').update({ media_urls: urls }).eq('id', review.id);
      if (updateError) throw updateError;
      setReviews(prev => prev.map(item => item.id === review.id ? { ...item, media_urls: urls } : item));
    } catch (err: any) {
      setError(err.message || 'মিডিয়া সরানো যায়নি।');
    }
  };

  if (loading) return <LoadingBox />;

  return (
    <div>
      <PageHeader
        title="Reviews"
        description={`${reviews.length} reviews`}
        action={
          <button
            onClick={load}
            className="px-4 py-2 rounded-lg border bg-white flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        }
      />

      <ErrorBox error={error} retry={load} />

      <div className="space-y-4">
        {reviews.map((review) => (
          <div
            key={review.id}
            className="bg-white rounded-xl border p-5"
          >
            <div className="flex flex-col md:flex-row gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="font-bold">
                    {review.customer_name ||
                      'Customer'}
                  </div>

                  {review.is_verified && (
                    <span className="text-xs text-green-600 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Verified
                    </span>
                  )}

                  {review.is_approved ? (
                    <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded-full">
                      Approved
                    </span>
                  ) : (
                    <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-1 rounded-full">
                      Pending
                    </span>
                  )}
                </div>

                <div className="text-sm text-gray-500 mt-1">
                  {review.product
                    ?.name_en ||
                    review.product
                      ?.name_bn ||
                    'Product'}
                  {review.location
                    ? ` • ${review.location}`
                    : ''}
                </div>

                <div className="flex gap-1 mt-3">
                  {Array.from({
                    length: 5,
                  }).map((_, index) => (
                    <Star
                      key={index}
                      className={`w-4 h-4 ${
                        index <
                        Number(
                          review.rating ||
                            0
                        )
                          ? 'fill-yellow-400 text-yellow-400'
                          : 'text-gray-300'
                      }`}
                    />
                  ))}
                </div>

                <p className="mt-3 text-gray-700">
                  {review.review_bn ||
                    review.review ||
                    '-'}
                </p>
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {(Array.isArray(review.media_urls) ? review.media_urls : []).map((url: string, mediaIndex: number) => (
                    <div key={url} className="relative overflow-hidden rounded-xl border bg-gray-50">
                      {/\.(mp4|webm|mov)(\?|$)/i.test(url) ? <video src={url} controls preload="metadata" playsInline className="aspect-[4/5] w-full bg-black object-cover" /> : <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Review media ${mediaIndex + 1}`} loading="lazy" className="aspect-[4/5] w-full object-cover" /></a>}
                      <button type="button" onClick={() => removeReviewMedia(review, url)} className="absolute right-2 top-2 rounded-full bg-white/95 p-2 text-red-600 shadow" aria-label="Remove media"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  ))}
                </div>
                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/10">
                  <Upload className="h-4 w-4" />
                  {uploadingMediaReview === review.id ? 'Uploading…' : 'ছবি/ভিডিও আপলোড'}
                  <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" disabled={uploadingMediaReview === review.id} className="sr-only" onChange={event => { void addReviewMedia(review, event.currentTarget.files); event.currentTarget.value = ''; }} />
                </label>
                <p className="mt-1 text-xs text-gray-500">ছবির প্রস্তাবিত সাইজ: 1080 × 1350 px (4:5 portrait)। ভিডিওর জন্য নির্দিষ্ট dimension নেই। সর্বোচ্চ ৫০টি মিডিয়া · প্রতিটি ৩০ MB পর্যন্ত।</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedReview(review)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/10"
                  >
                    <Eye className="h-3.5 w-3.5" /> Customer Details
                  </button>
                  {reviewDetails.find((detail) => detail.review_id === review.id)?.customer_phone && (
                    <a
                      href={`tel:${reviewDetails.find((detail) => detail.review_id === review.id)?.customer_phone}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                    >
                      Call: {reviewDetails.find((detail) => detail.review_id === review.id)?.customer_phone}
                    </a>
                  )}
                </div>
              </div>

              <div className="flex md:flex-col gap-2 md:w-32">
                <button
                  onClick={() =>
                    toggleApproval(
                      review
                    )
                  }
                  className={`flex-1 md:w-full px-3 py-2 rounded-lg text-sm ${
                    review.is_approved
                      ? 'bg-yellow-50 text-yellow-700'
                      : 'bg-green-50 text-green-700'
                  }`}
                >
                  {review.is_approved
                    ? 'Unapprove'
                    : 'Approve'}
                </button>

                <button
                  onClick={() =>
                    deleteReview(
                      review.id
                    )
                  }
                  className="flex-1 md:w-full px-3 py-2 rounded-lg bg-red-50 text-red-600 text-sm"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {reviews.length === 0 && (
        <div className="bg-white rounded-xl border">
          <EmptyState text="No reviews found." />
        </div>
      )}

      {selectedReview && (() => {
        const selectedPhone = reviewDetails.find((detail) => detail.review_id === selectedReview.id)?.customer_phone || '';
        const phone = normalizePhone(selectedPhone);
        const matchedOrders = phone
          ? orders.filter((order) => normalizePhone(order.mobile || order.customer_phone) === phone)
          : [];
        return (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 sm:p-5" onClick={() => setSelectedReview(null)}>
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
              <div className="sticky top-0 flex items-center justify-between border-b bg-white px-5 py-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Review Customer Details</h3>
                  <p className="text-xs text-gray-500">Private admin-only information</p>
                </div>
                <button type="button" onClick={() => setSelectedReview(null)} className="rounded-lg p-2 hover:bg-gray-100" aria-label="Close customer details"><X className="h-5 w-5" /></button>
              </div>
              <div className="space-y-4 p-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border bg-gray-50 p-4"><p className="text-xs text-gray-500">Customer Name</p><p className="mt-1 font-semibold">{selectedReview.customer_name || '—'}</p></div>
                  <div className="rounded-xl border bg-gray-50 p-4"><p className="text-xs text-gray-500">Order Phone Number</p>{selectedPhone ? <a className="mt-1 inline-block font-semibold text-primary" href={`tel:${selectedPhone}`}>{selectedPhone}</a> : <p className="mt-1 text-sm text-gray-500">এই রিভিউয়ের সঙ্গে ফোন নম্বর সংরক্ষিত নেই।</p>}</div>
                  <div className="rounded-xl border bg-gray-50 p-4"><p className="text-xs text-gray-500">Product</p><p className="mt-1 font-medium">{selectedReview.product?.name_bn || selectedReview.product?.name_en || 'Product'}</p></div>
                  <div className="rounded-xl border bg-gray-50 p-4"><p className="text-xs text-gray-500">Review Date</p><p className="mt-1 font-medium">{dateTime(selectedReview.created_at)}</p></div>
                </div>
                <div className="rounded-xl border p-4">
                  <h4 className="font-semibold">Matching Orders ({matchedOrders.length})</h4>
                  {matchedOrders.length ? (
                    <div className="mt-3 space-y-2">
                      {matchedOrders.map((order) => (
                        <div key={order.id} className="rounded-lg bg-gray-50 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-semibold">#{displayOrderNumber(order)}</p>
                            <StatusBadge status={order.status} />
                          </div>
                          <p className="mt-1 text-sm text-gray-600">{dateTime(order.created_at)} · {money(order.grand_total ?? order.total)}</p>
                          <p className="mt-1 text-xs text-gray-500">{[order.district, order.area, order.address].filter(Boolean).join(', ') || 'ঠিকানা নেই'}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-gray-500">{selectedPhone ? 'এই নম্বরের সঙ্গে কোনো অর্ডার মেলেনি।' : 'ফোন নম্বর না থাকায় অর্ডার মেলানো যায়নি।'}</p>
                  )}
                </div>
                <div className="flex justify-end"><button type="button" onClick={() => setSelectedReview(null)} className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-gray-50">Close</button></div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

/* =========================================================
   COUPONS
========================================================= */

function CouponsView() {
  const [coupons, setCoupons] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<
    'percentage' | 'fixed'
  >('percentage');
  const [discountValue, setDiscountValue] = useState('');
  const [minimumOrder, setMinimumOrder] = useState('');
  const [maximumDiscount, setMaximumDiscount] = useState('');
  const [usageLimit, setUsageLimit] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [isActive, setIsActive] = useState(true);

  const resetForm = () => {
    setEditingId(null);
    setCode('');
    setDescription('');
    setDiscountType('percentage');
    setDiscountValue('');
    setMinimumOrder('');
    setMaximumDiscount('');
    setUsageLimit('');
    setStartsAt('');
    setExpiresAt('');
    setIsActive(true);
    setError('');
  };

  const loadCoupons = async () => {
    setLoading(true);
    setError('');

    try {
      const { data, error } = await supabase
        .from('coupons')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      setCoupons(data || []);
    } catch (err: any) {
      setError(err.message || 'Coupons load failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCoupons();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    setSaving(true);
    setError('');

    try {
      if (!code.trim()) {
        throw new Error('Coupon code is required.');
      }

      if (
        !discountValue ||
        Number(discountValue) <= 0
      ) {
        throw new Error(
          'Discount value must be greater than 0.'
        );
      }

      if (
        discountType === 'percentage' &&
        Number(discountValue) > 100
      ) {
        throw new Error(
          'Percentage discount cannot be more than 100%.'
        );
      }

      const payload = {
        code: code.trim().toUpperCase(),
        description: description.trim() || null,
        discount_type: discountType,
        discount_value: Number(discountValue),
        minimum_order: Number(minimumOrder || 0),
        maximum_discount:
          discountType === 'percentage' &&
          maximumDiscount !== ''
            ? Number(maximumDiscount)
            : null,
        usage_limit:
          usageLimit !== ''
            ? Number(usageLimit)
            : null,
        starts_at: startsAt
          ? new Date(startsAt).toISOString()
          : null,
        expires_at: expiresAt
          ? new Date(expiresAt).toISOString()
          : null,
        is_active: isActive,
        updated_at: new Date().toISOString(),
      };

      if (editingId) {
        const { error } = await supabase
          .from('coupons')
          .update(payload)
          .eq('id', editingId);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('coupons')
          .insert({
            ...payload,
            used_count: 0,
          });

        if (error) throw error;
      }

      resetForm();
      await loadCoupons();
    } catch (err: any) {
      setError(
        err.message || 'Coupon save failed.'
      );
    } finally {
      setSaving(false);
    }
  };

  const editCoupon = (coupon: any) => {
    setEditingId(coupon.id);

    setCode(coupon.code || '');
    setDescription(coupon.description || '');

    setDiscountType(
      coupon.discount_type === 'fixed'
        ? 'fixed'
        : 'percentage'
    );

    setDiscountValue(
      coupon.discount_value != null
        ? String(coupon.discount_value)
        : ''
    );

    setMinimumOrder(
      coupon.minimum_order != null
        ? String(coupon.minimum_order)
        : ''
    );

    setMaximumDiscount(
      coupon.maximum_discount != null
        ? String(coupon.maximum_discount)
        : ''
    );

    setUsageLimit(
      coupon.usage_limit != null
        ? String(coupon.usage_limit)
        : ''
    );

    setStartsAt(
      coupon.starts_at
        ? new Date(coupon.starts_at)
            .toISOString()
            .slice(0, 16)
        : ''
    );

    setExpiresAt(
      coupon.expires_at
        ? new Date(coupon.expires_at)
            .toISOString()
            .slice(0, 16)
        : ''
    );

    setIsActive(Boolean(coupon.is_active));

    setTimeout(() => {
      window.scrollTo({
        top: 0,
        behavior: 'smooth',
      });
    }, 50);
  };

  const toggleActive = async (coupon: any) => {
    try {
      setError('');

      const { error } = await supabase
        .from('coupons')
        .update({
          is_active: !coupon.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq('id', coupon.id);

      if (error) throw error;

      await loadCoupons();
    } catch (err: any) {
      setError(
        err.message ||
          'Coupon status update failed.'
      );
    }
  };

  const deleteCoupon = async (coupon: any) => {
    if (
      !window.confirm(
        `Coupon "${coupon.code}" delete করতে চান?`
      )
    ) {
      return;
    }

    try {
      setError('');

      const { error } = await supabase
        .from('coupons')
        .delete()
        .eq('id', coupon.id);

      if (error) throw error;

      if (editingId === coupon.id) {
        resetForm();
      }

      await loadCoupons();
    } catch (err: any) {
      setError(
        err.message || 'Coupon delete failed.'
      );
    }
  };

  const formatDiscount = (coupon: any) => {
    if (coupon.discount_type === 'fixed') {
      return formatPrice(
        Number(coupon.discount_value || 0)
      );
    }

    return `${Number(
      coupon.discount_value || 0
    )}%`;
  };

  if (loading) {
    return <LoadingBox />;
  }

  return (
    <div>
      <PageHeader
        title="Coupons"
        description={`${coupons.length} total coupons`}
        action={
          <button
            type="button"
            onClick={loadCoupons}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        }
      />

      <ErrorBox
        error={error}
        retry={loadCoupons}
      />

      {/* CREATE / EDIT COUPON */}
      <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              {editingId
                ? 'Edit Coupon'
                : 'Create Coupon'}
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              Create discount codes for your customers.
            </p>
          </div>

          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-5"
        >
          {/* CODE + DESCRIPTION */}
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Coupon Code *
              </label>

              <input
                type="text"
                value={code}
                onChange={(e) =>
                  setCode(
                    e.target.value.toUpperCase()
                  )
                }
                placeholder="WELCOME10"
                required
                autoComplete="off"
                className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Description
              </label>

              <input
                type="text"
                value={description}
                onChange={(e) =>
                  setDescription(e.target.value)
                }
                placeholder="10% welcome discount"
                autoComplete="off"
                className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-500"
              />
            </div>
          </div>

          {/* DISCOUNT TYPE + VALUE + MINIMUM */}
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Discount Type
              </label>

              <select
                value={discountType}
                onChange={(e) =>
                  setDiscountType(
                    e.target.value as
                      | 'percentage'
                      | 'fixed'
                  )
                }
                className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-500"
              >
                <option value="percentage">
                  Percentage (%)
                </option>

                <option value="fixed">
                  Fixed Amount (৳)
                </option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                {discountType === 'percentage'
                  ? 'Discount Percentage *'
                  : 'Discount Amount *'}
              </label>

              <input
                type="number"
                min="0"
                step="0.01"
                value={discountValue}
                onChange={(e) =>
                  setDiscountValue(e.target.value)
                }
                placeholder={
                  discountType === 'percentage'
                    ? '10'
                    : '100'
                }
                required
                className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Minimum Order
              </label>

              <input
                type="number"
                min="0"
                step="0.01"
                value={minimumOrder}
                onChange={(e) =>
                  setMinimumOrder(e.target.value)
                }
                placeholder="500"
                className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-500"
              />
            </div>
          </div>

          {/* MAX DISCOUNT + USAGE + ACTIVE */}
          <div className="grid gap-4 md:grid-cols-3">
            {discountType === 'percentage' && (
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Maximum Discount
                </label>

                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={maximumDiscount}
                  onChange={(e) =>
                    setMaximumDiscount(
                      e.target.value
                    )
                  }
                  placeholder="200"
                  className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-500"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Usage Limit
              </label>

              <input
                type="number"
                min="1"
                step="1"
                value={usageLimit}
                onChange={(e) =>
                  setUsageLimit(e.target.value)
                }
                placeholder="100"
                className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-500"
              />
            </div>

            <div className="flex items-center pt-6">
              <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-gray-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) =>
                    setIsActive(e.target.checked)
                  }
                  className="h-4 w-4 rounded border-gray-300"
                />

                <span>Coupon Active</span>
              </label>
            </div>
          </div>

          {/* DATES */}
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Start Date
              </label>

              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) =>
                  setStartsAt(e.target.value)
                }
                className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Expiry Date
              </label>

              <input
                type="datetime-local"
                value={expiresAt}
                onChange={(e) =>
                  setExpiresAt(e.target.value)
                }
                className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-500"
              />
            </div>
          </div>

          {/* BUTTONS */}
          <div className="flex gap-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}

              {editingId
                ? 'Update Coupon'
                : 'Create Coupon'}
            </button>

            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Clear
            </button>
          </div>
        </form>
      </div>

      {/* COUPON LIST */}
      <div className="space-y-4">
        {coupons.map((coupon) => {
          const usageLimitValue =
            coupon.usage_limit;

          const usedCount = Number(
            coupon.used_count || 0
          );

          const usageText =
            usageLimitValue != null
              ? `${usedCount} / ${usageLimitValue}`
              : `${usedCount} used`;

          const expired =
            coupon.expires_at &&
            new Date(coupon.expires_at) <
              new Date();

          return (
            <div
              key={coupon.id}
              className="rounded-xl border border-gray-200 bg-white p-5"
            >
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-gray-100 px-3 py-1.5 font-mono text-sm font-bold text-gray-900">
                      {coupon.code}
                    </span>

                    {coupon.is_active ? (
                      <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-medium text-green-700">
                        Active
                      </span>
                    ) : (
                      <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">
                        Inactive
                      </span>
                    )}

                    {expired && (
                      <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-700">
                        Expired
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-sm text-gray-600">
                    {coupon.description ||
                      'No description'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-gray-400">
                      Discount
                    </p>

                    <p className="mt-1 font-semibold text-gray-900">
                      {formatDiscount(coupon)}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">
                      Min Order
                    </p>

                    <p className="mt-1 font-semibold text-gray-900">
                      {formatPrice(
                        Number(
                          coupon.minimum_order || 0
                        )
                      )}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">
                      Usage
                    </p>

                    <p className="mt-1 font-semibold text-gray-900">
                      {usageText}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">
                      Expires
                    </p>

                    <p className="mt-1 text-sm font-medium text-gray-900">
                      {coupon.expires_at
                        ? dateTime(
                            coupon.expires_at
                          )
                        : 'No expiry'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      toggleActive(coupon)
                    }
                    className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    {coupon.is_active
                      ? 'Deactivate'
                      : 'Activate'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      editCoupon(coupon)
                    }
                    className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <Edit className="h-4 w-4" />
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      deleteCoupon(coupon)
                    }
                    className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-100"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {coupons.length === 0 && (
        <EmptyState
          title="No coupons found"
          description="Create your first coupon using the form above."
        />
      )}
    </div>
  );
}

/* =========================================================
   BANNERS
========================================================= */

function ShopAllImageSettings() {
  const [settings, setSettings] = useState({
    desktop_image_url: '',
    mobile_image_url: '',
    is_active: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<'desktop' | 'mobile' | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const { data, error } = await supabase
        .from('shop_page_settings')
        .select('desktop_image_url, mobile_image_url, is_active')
        .eq('id', 1)
        .maybeSingle();
      if (error) throw error;
      if (data) {
        setSettings({
          desktop_image_url: data.desktop_image_url || '',
          mobile_image_url: data.mobile_image_url || '',
          is_active: data.is_active ?? false,
        });
      }
    } catch (err: any) {
      setError(err.message || 'Shop All image settings load failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const uploadShopImage = async (event: React.ChangeEvent<HTMLInputElement>, type: 'desktop' | 'mobile') => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(type);
    setError('');
    setSaved(false);
    try {
      const url = await uploadImage(file, 'banners');
      setSettings((previous) => ({
        ...previous,
        [type === 'desktop' ? 'desktop_image_url' : 'mobile_image_url']: url,
      }));
    } catch (err: any) {
      setError(err.message || 'Image upload failed.');
    } finally {
      setUploading(null);
      event.target.value = '';
    }
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      if (!settings.desktop_image_url.trim() && !settings.mobile_image_url.trim() && settings.is_active) {
        throw new Error('ছবি আপলোড করুন অথবা Shop All image OFF করুন।');
      }
      const { error } = await supabase.from('shop_page_settings').upsert({
        id: 1,
        desktop_image_url: settings.desktop_image_url.trim() || null,
        mobile_image_url: settings.mobile_image_url.trim() || null,
        is_active: settings.is_active,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'id' });
      if (error) throw error;
      setSaved(true);
    } catch (err: any) {
      setError(err.message || 'Shop All image settings save failed.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="mb-6 rounded-xl border bg-white p-5 text-sm text-gray-500">Shop All image settings loading...</div>;

  return (
    <section className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
      <div className="mb-4">
        <h2 className="text-lg font-bold text-gray-900">Shop All Page Image</h2>
        <p className="mt-1 text-sm text-gray-500">Shop All পেজে শিরোনাম যে অংশে আছে, ছবিটি সেই পুরো অংশের ব্যাকগ্রাউন্ড হিসেবে দেখাবে।</p>
      </div>

      <div className="mb-5 grid gap-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-900 sm:grid-cols-2">
        <div>
          <p className="font-semibold">Desktop image size</p>
          <p>1920 × 188 px (Desktop)</p>
        </div>
        <div>
          <p className="font-semibold">Mobile image size</p>
          <p>900 × 344 px (Mobile)</p>
        </div>
        <p className="sm:col-span-2 text-xs">JPG, PNG বা WebP ব্যবহার করুন। সর্বোচ্চ ফাইল সাইজ 5MB। আলাদা Mobile image না দিলে Desktop image-ই ব্যবহার হবে।</p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {(['desktop', 'mobile'] as const).map((type) => {
          const key = type === 'desktop' ? 'desktop_image_url' : 'mobile_image_url';
          const title = type === 'desktop' ? 'Desktop Banner' : 'Mobile Banner';
          return (
            <div key={type} className="min-w-0">
              <label className="mb-2 block text-sm font-semibold text-gray-800">{title}</label>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 px-4 py-3 text-sm hover:border-primary">
                {uploading === type ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {uploading === type ? 'Uploading...' : 'Upload Image'}
                <input type="file" accept="image/*" className="hidden" onChange={(event) => uploadShopImage(event, type)} disabled={uploading !== null} />
              </label>
              <input
                value={settings[key]}
                onChange={(event) => { setSettings((previous) => ({ ...previous, [key]: event.target.value })); setSaved(false); }}
                placeholder="অথবা image URL দিন"
                className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
              {settings[key] && (
                <div className="mt-2 overflow-hidden rounded-lg border">
                  <img src={settings[key]} alt={title + ' preview'} className="max-h-48 w-full object-contain bg-gray-50" />
                  <button type="button" onClick={() => { setSettings((previous) => ({ ...previous, [key]: '' })); setSaved(false); }} className="w-full border-t px-3 py-2 text-xs text-red-600 hover:bg-red-50">Remove image</button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Checkbox label="Show image on Shop All page (ON/OFF)" checked={settings.is_active} onChange={(checked) => { setSettings((previous) => ({ ...previous, is_active: checked })); setSaved(false); }} />
        <button type="button" onClick={save} disabled={saving || uploading !== null} className="btn-primary flex items-center gap-2 rounded-lg px-5 py-2.5">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Shop All Image
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      {saved && <p className="mt-3 text-sm text-green-700">Shop All image settings saved successfully.</p>}
    </section>
  );
}

function BannersView() {
  const emptyForm = {
    small_text_bn: '',
    title_bn: '',
    description_bn: '',
    button_text_bn: '',
    button_link: '/shop',
    desktop_image_url: '',
    mobile_image_url: '',
    start_at: '',
    end_at: '',
    sort_order: '0',
    is_active: true,
  };

  const [banners, setBanners] = useState<Banner[]>([]);
  const [form, setForm] = useState<any>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<'desktop' | 'mobile' | null>(null);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const { data, error } = await supabase.from('banners').select('*').order('sort_order', { ascending: true });
      if (error) throw error;
      setBanners(data || []);
    } catch (err: any) {
      setError(err.message || 'Banners load failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const saveBanner = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (!form.desktop_image_url.trim() && !form.mobile_image_url.trim()) {
        throw new Error('কমপক্ষে একটি Desktop বা Mobile banner image দিন।');
      }
      if (form.start_at && form.end_at && new Date(form.end_at) <= new Date(form.start_at)) {
        throw new Error('End date/time অবশ্যই Start date/time-এর পরে হতে হবে।');
      }

      const payload = {
        small_text_bn: form.small_text_bn.trim(),
        title_bn: form.title_bn.trim(),
        description_bn: form.description_bn.trim(),
        button_text_bn: form.button_text_bn.trim(),
        button_link: form.button_link.trim(),
        image_url: form.desktop_image_url.trim() || form.mobile_image_url.trim(),
        desktop_image_url: form.desktop_image_url.trim() || null,
        mobile_image_url: form.mobile_image_url.trim() || null,
        start_at: form.start_at ? new Date(form.start_at).toISOString() : null,
        end_at: form.end_at ? new Date(form.end_at).toISOString() : null,
        sort_order: Number(form.sort_order || 0),
        is_active: Boolean(form.is_active),
      };

      const query = editingId
        ? supabase.from('banners').update(payload).eq('id', editingId)
        : supabase.from('banners').insert(payload);

      const { error } = await query;
      if (error) throw error;

      setForm(emptyForm);
      setEditingId(null);
      setShowForm(false);
      await load();
    } catch (err: any) {
      setError(err.message || 'Banner save failed.');
    } finally {
      setSaving(false);
    }
  };

  const deleteBanner = async (id: string) => {
    if (!window.confirm('Banner delete করতে চান?')) return;
    try {
      const { error } = await supabase.from('banners').delete().eq('id', id);
      if (error) throw error;
      await load();
    } catch (err: any) {
      setError(err.message || 'Banner delete failed.');
    }
  };

  const uploadBannerImage = async (e: React.ChangeEvent<HTMLInputElement>, type: 'desktop' | 'mobile') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(type);
    setError('');
    try {
      const url = await uploadImage(file, 'banners');
      setForm((p: any) => ({
        ...p,
        [type === 'desktop' ? 'desktop_image_url' : 'mobile_image_url']: url,
      }));
    } catch (err: any) {
      setError(err.message || 'Image upload failed.');
    } finally {
      setUploading(null);
      e.target.value = '';
    }
  };

  const openEdit = (banner: Banner) => {
    const toLocal = (value: string | null) => value ? new Date(value).toISOString().slice(0, 16) : '';
    setEditingId(banner.id);
    setForm({
      small_text_bn: banner.small_text_bn || '',
      title_bn: banner.title_bn || '',
      description_bn: banner.description_bn || '',
      button_text_bn: banner.button_text_bn || '',
      button_link: banner.button_link || '/shop',
      desktop_image_url: banner.desktop_image_url || banner.image_url || '',
      mobile_image_url: banner.mobile_image_url || '',
      start_at: toLocal(banner.start_at),
      end_at: toLocal(banner.end_at),
      sort_order: String(banner.sort_order ?? 0),
      is_active: banner.is_active ?? true,
    });
    setShowForm(true);
    setError('');
  };

  if (loading) return <LoadingBox />;

  return (
    <div>
      <ShopAllImageSettings />
      <PageHeader
        title="Homepage Banners"
        description="Add, schedule, reorder and manage responsive banners"
        action={
          <button onClick={() => { setEditingId(null); setForm(emptyForm); setShowForm(true); setError(''); }}
            className="btn-primary px-4 py-2 rounded-lg flex items-center gap-2">
            <Plus className="w-4 h-4" /> Add Banner
          </button>
        }
      />

      <ErrorBox error={error} retry={load} />

      {showForm && (
        <div className="bg-white rounded-xl border p-5 mb-6">
          <div className="flex justify-between items-center mb-5">
            <h3 className="font-bold text-lg">{editingId ? 'Edit Banner' : 'Add Banner'}</h3>
            <button onClick={() => setShowForm(false)}><X /></button>
          </div>

          <form onSubmit={saveBanner} className="space-y-5">
            <div className="grid md:grid-cols-2 gap-4">
              <Input label="Small Text" value={form.small_text_bn} onChange={(value) => setForm((p: any) => ({ ...p, small_text_bn: value }))} />
              <Input label="Title" value={form.title_bn} onChange={(value) => setForm((p: any) => ({ ...p, title_bn: value }))} />
              <Input label="Button Text" value={form.button_text_bn} onChange={(value) => setForm((p: any) => ({ ...p, button_text_bn: value }))} />
              <Input label="Button Link" value={form.button_link} onChange={(value) => setForm((p: any) => ({ ...p, button_link: value }))} />
              <Input label="Sort Order" type="number" value={form.sort_order} onChange={(value) => setForm((p: any) => ({ ...p, sort_order: value }))} />
              <TextArea label="Description" value={form.description_bn} onChange={(value) => setForm((p: any) => ({ ...p, description_bn: value }))} />
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {(['desktop', 'mobile'] as const).map((type) => {
                const key = type === 'desktop' ? 'desktop_image_url' : 'mobile_image_url';
                return (
                  <div key={type}>
                    <label className="block text-sm font-medium mb-2">{type === 'desktop' ? 'Desktop Banner Image' : 'Mobile Banner Image'}</label>
                    <p className="mb-2 text-xs text-gray-500">{type === 'desktop' ? 'Recommended size: 1200 × 1500 px (portrait).' : 'Recommended size: 1200 × 960 px (landscape).'}</p>
                    <div className="flex flex-col gap-2">
                      <label className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border cursor-pointer">
                        {uploading === type ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {uploading === type ? 'Uploading...' : 'Upload Image'}
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadBannerImage(e, type)} disabled={uploading !== null} />
                      </label>
                      <input value={form[key]} onChange={(e) => setForm((p: any) => ({ ...p, [key]: e.target.value }))} placeholder="Or paste image URL"
                        className="w-full border border-gray-300 rounded-lg px-3 py-2" />
                      {form[key] && <img src={form[key]} alt="" className="w-full h-36 object-cover rounded-lg border" />}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <Input label="Start Date & Time" type="datetime-local" value={form.start_at} onChange={(value) => setForm((p: any) => ({ ...p, start_at: value }))} />
              <Input label="End Date & Time" type="datetime-local" value={form.end_at} onChange={(value) => setForm((p: any) => ({ ...p, end_at: value }))} />
            </div>

            <Checkbox label="Show Banner (ON/OFF)" checked={form.is_active} onChange={(checked) => setForm((p: any) => ({ ...p, is_active: checked }))} />

            <div className="flex gap-3">
              <button type="submit" disabled={saving} className="btn-primary px-5 py-2.5 rounded-lg flex items-center gap-2">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {editingId ? 'Update Banner' : 'Add Banner'}
              </button>
              <button type="button" onClick={() => setShowForm(false)} className="px-5 py-2.5 rounded-lg border">Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        {banners.map((banner) => (
          <div key={banner.id} className="bg-white rounded-xl border overflow-hidden">
            {(banner.desktop_image_url || banner.image_url) && (
              <img src={banner.desktop_image_url || banner.image_url || ''} alt="" className="w-full h-48 object-cover" />
            )}
            <div className="p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs text-gray-500">#{banner.sort_order} · {banner.button_text_bn || 'No button'}</div>
                <span className={banner.is_active ? 'text-green-600 text-xs font-medium' : 'text-red-600 text-xs font-medium'}>
                  {banner.is_active ? 'ON' : 'OFF'}
                </span>
              </div>
              <h3 className="font-bold text-xl mt-2">{banner.title_bn}</h3>
              <p className="text-sm text-gray-600 mt-2">{banner.description_bn}</p>
              <div className="text-xs text-gray-500 mt-3">
                {banner.start_at ? dateTime(banner.start_at) : 'No start'} → {banner.end_at ? dateTime(banner.end_at) : 'No end'}
              </div>
              <div className="flex items-center justify-end mt-4">
                <div className="flex gap-2">
                  <button onClick={() => openEdit(banner)} className="p-2 hover:bg-gray-100 rounded-lg"><Edit className="w-4 h-4" /></button>
                  <button onClick={() => deleteBanner(banner.id)} className="p-2 hover:bg-red-50 text-red-600 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {banners.length === 0 && <div className="bg-white rounded-xl border"><EmptyState text="No banners found." /></div>}
    </div>
  );
}

/* =========================================================
   INVENTORY
========================================================= */

function InventoryView() {
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<OrderItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');

    try {
      const [
        { data: productsData, error: productsError },
        { data: ordersData, error: ordersError },
        { data: itemsData, error: itemsError },
      ] = await Promise.all([
        supabase
          .from('products')
          .select(
            'id,name_en,name_bn,sku,stock,image_url,updated_at'
          )
          .order('stock', { ascending: true }),

        supabase
          .from('orders')
          .select('id,status'),

        supabase
          .from('order_items')
          .select(
            'id,order_id,product_id,product_name,price,quantity,image_url'
          ),
      ]);

      if (productsError) throw productsError;
      if (ordersError) throw ordersError;
      if (itemsError) throw itemsError;

      setProducts(productsData || []);
      setOrders(ordersData || []);
      setItems(itemsData || []);
    } catch (err: any) {
      setError(err?.message || 'Inventory load failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  /*
   * Only Delivered orders count as sold.
   */
  const deliveredOrderIds = useMemo(() => {
    return new Set(
      orders
        .filter(
          (order) =>
            String(order.status || '').trim().toLowerCase() ===
            'delivered'
        )
        .map((order) => order.id)
    );
  }, [orders]);

  /*
   * Calculate sold quantity for each product.
   */
  const soldByProduct = useMemo(() => {
    const result: Record<string, number> = {};

    for (const item of items) {
      if (!item.product_id) continue;

      if (!deliveredOrderIds.has(item.order_id)) {
        continue;
      }

      const quantity = Math.max(
        0,
        Number(item.quantity) || 0
      );

      result[item.product_id] =
        (result[item.product_id] || 0) + quantity;
    }

    return result;
  }, [items, deliveredOrderIds]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) {
      return products;
    }

    return products.filter((product) => {
      const nameEn = String(product.name_en || '').toLowerCase();
      const nameBn = String(product.name_bn || '').toLowerCase();
      const sku = String(product.sku || '').toLowerCase();

      return (
        nameEn.includes(query) ||
        nameBn.includes(query) ||
        sku.includes(query)
      );
    });
  }, [products, search]);

  const updateStock = async (
    productId: string,
    value: string
  ) => {
    const parsed = Number(value);

    if (!Number.isFinite(parsed)) {
      return;
    }

    const stock = Math.max(
      0,
      Math.floor(parsed)
    );

    setSavingId(productId);
    setError('');

    try {
      const { error: updateError } = await supabase
        .from('products')
        .update({
          stock,
          updated_at: new Date().toISOString(),
        })
        .eq('id', productId);

      if (updateError) {
        throw updateError;
      }

      setProducts((current) =>
        current.map((product) =>
          product.id === productId
            ? {
                ...product,
                stock,
              }
            : product
        )
      );
    } catch (err: any) {
      setError(
        err?.message || 'Stock update failed.'
      );
    } finally {
      setSavingId(null);
    }
  };

  const getStockStatus = (stock: number) => {
    if (stock <= 0) {
      return {
        label: 'Out of Stock',
        className:
          'bg-red-100 text-red-700 border-red-200',
      };
    }

    if (stock <= 5) {
      return {
        label: 'Low Stock',
        className:
          'bg-amber-100 text-amber-700 border-amber-200',
      };
    }

    return {
      label: 'In Stock',
      className:
        'bg-green-100 text-green-700 border-green-200',
    };
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Inventory
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Manage product stock and delivered sales.
          </p>
        </div>

        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw
            className={`h-4 w-4 ${
              loading ? 'animate-spin' : ''
            }`}
          />

          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* Search */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />

          <input
            type="text"
            value={search}
            onChange={(e) =>
              setSearch(e.target.value)
            }
            placeholder="Search product name or SKU..."
            className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-4 text-sm outline-none transition focus:border-gray-500 focus:ring-2 focus:ring-gray-100"
          />
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Loading */}
      {loading ? (
        <div className="rounded-xl border border-gray-200 bg-white p-12 text-center text-sm text-gray-500">
          Loading inventory...
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-12 text-center">
          <Boxes className="mx-auto h-10 w-10 text-gray-300" />

          <p className="mt-3 text-sm font-medium text-gray-700">
            No products found.
          </p>

          {search && (
            <p className="mt-1 text-xs text-gray-500">
              Try another product name or SKU.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredProducts.map((product) => {
            const stock = Math.max(
              0,
              Math.floor(Number(product.stock) || 0)
            );

            const sold = Math.max(
              0,
              Math.floor(
                Number(
                  soldByProduct[product.id] || 0
                )
              )
            );

            const status = getStockStatus(stock);

            return (
              <div
                key={product.id}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition hover:shadow-md"
              >
                {/* Product information */}
                <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 items-center gap-4">
                    {product.image_url ? (
                      <img
                        src={product.image_url}
                        alt={
                          product.name_en ||
                          product.name_bn ||
                          'Product'
                        }
                        className="h-16 w-16 flex-shrink-0 rounded-xl border border-gray-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-xl bg-gray-100 text-xs text-gray-400">
                        No Image
                      </div>
                    )}

                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-gray-900">
                        {product.name_en ||
                          product.name_bn ||
                          'Unnamed Product'}
                      </h3>

                      {product.name_bn &&
                        product.name_en && (
                          <p className="mt-1 text-sm text-gray-500">
                            {product.name_bn}
                          </p>
                        )}

                      <p className="mt-1 text-xs text-gray-400">
                        SKU:{' '}
                        <span className="font-medium text-gray-600">
                          {product.sku || 'Not set'}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Inventory information */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:min-w-[620px]">
                    {/* Current Stock */}
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <p className="text-xs font-medium text-gray-500">
                        Current Stock
                      </p>

                      <div className="mt-2 flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={stock}
                          onChange={(e) => {
                            const value =
                              Math.max(
                                0,
                                Math.floor(
                                  Number(
                                    e.target.value
                                  ) || 0
                                )
                              );

                            setProducts((current) =>
                              current.map(
                                (item) =>
                                  item.id ===
                                  product.id
                                    ? {
                                        ...item,
                                        stock:
                                          value,
                                      }
                                    : item
                              )
                            );
                          }}
                          onBlur={(e) =>
                            updateStock(
                              product.id,
                              e.target.value
                            )
                          }
                          className="w-full rounded-md border border-gray-300 bg-white px-2.5 py-2 text-sm font-semibold text-gray-900 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-200"
                        />
                      </div>

                      {savingId === product.id && (
                        <p className="mt-1 text-xs text-gray-500">
                          Saving...
                        </p>
                      )}
                    </div>

                    {/* Sold */}
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <p className="text-xs font-medium text-gray-500">
                        Sold
                      </p>

                      <p className="mt-2 text-xl font-bold text-gray-900">
                        {sold}
                      </p>

                      <p className="mt-0.5 text-[11px] text-gray-400">
                        Delivered orders
                      </p>
                    </div>

                    {/* Status */}
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <p className="text-xs font-medium text-gray-500">
                        Status
                      </p>

                      <span
                        className={`mt-2 inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${status.className}`}
                      >
                        {status.label}
                      </span>
                    </div>

                    {/* Product ID / count */}
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <p className="text-xs font-medium text-gray-500">
                        Product
                      </p>

                      <p className="mt-2 text-sm font-semibold text-gray-900">
                        Active
                      </p>

                      <p className="mt-0.5 text-[11px] text-gray-400">
                        Inventory item
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Information */}
      <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-700">
        <strong>Sold quantity:</strong> Only quantities from
        Delivered orders are counted.
      </div>
    </div>
  );
}

/* =========================================================
   REPORTS
========================================================= */

function ReportsView() {
  const [orders, setOrders] =
    useState<Order[]>([]);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState('');

  const load = async () => {
    setLoading(true);
    setError('');

    try {
      const { data, error } =
        await supabase
          .from('orders')
          .select('*')
          .order('created_at', {
            ascending: false,
          });

      if (error) throw error;

      setOrders(data || []);
    } catch (err: any) {
      setError(
        err.message ||
          'Reports load failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const delivered =
    orders.filter(
      (order) =>
        order.status ===
        'Delivered'
    );

  const nonCancelled =
    orders.filter(
      (order) =>
        order.status !==
        'Cancelled'
    );

  const realizedRevenue =
    delivered.reduce(
      (sum, order) =>
        sum +
        Number(
          order.grand_total ??
            order.total ??
            0
        ),
      0
    );

  const nonCancelledValue =
    nonCancelled.reduce(
      (sum, order) =>
        sum +
        Number(
          order.grand_total ??
            order.total ??
            0
        ),
      0
    );

  const averageDeliveredOrder =
    delivered.length > 0
      ? realizedRevenue /
        delivered.length
      : 0;

  const deliveryRate =
    nonCancelled.length > 0
      ? (delivered.length /
          nonCancelled.length) *
        100
      : 0;

  const statusCounts =
    ORDER_STATUSES.map(
      (status) => ({
        status,
        count: orders.filter(
          (order) =>
            order.status ===
            status
        ).length,
      })
    );

  const monthly = useMemo(() => {
    const result: {
      label: string;
      value: number;
    }[] = [];

    const now = new Date();

    for (let i = 5; i >= 0; i--) {
      const d = new Date(
        now.getFullYear(),
        now.getMonth() - i,
        1
      );

      const value = delivered
        .filter((order) => {
          const date = new Date(
            order.created_at
          );

          return (
            date.getFullYear() ===
              d.getFullYear() &&
            date.getMonth() ===
              d.getMonth()
          );
        })
        .reduce(
          (sum, order) =>
            sum +
            Number(
              order.grand_total ??
                order.total ??
                0
            ),
          0
        );

      result.push({
        label:
          d.toLocaleDateString(
            'en-US',
            {
              month: 'short',
            }
          ),
        value,
      });
    }

    return result;
  }, [orders]);

  if (loading) return <LoadingBox />;

  return (
    <div>
      <PageHeader
        title="Reports"
        description="Sales, orders and delivery performance"
        action={
          <button
            onClick={load}
            className="px-4 py-2 rounded-lg border bg-white flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        }
      />

      <ErrorBox error={error} retry={load} />

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Realized Revenue"
          value={money(
            realizedRevenue
          )}
          icon={BarChart3}
        />

        <StatCard
          title="Delivered AOV"
          value={money(
            averageDeliveredOrder
          )}
          icon={ShoppingBag}
        />

        <StatCard
          title="Delivery Rate"
          value={`${deliveryRate.toFixed(
            1
          )}%`}
          icon={CheckCircle2}
        />

        <StatCard
          title="Non-cancelled Order Value"
          value={money(
            nonCancelledValue
          )}
          icon={Package}
        />
      </div>

      <div className="grid xl:grid-cols-2 gap-6 mt-6">
        <div className="bg-white rounded-xl border p-5">
          <h3 className="font-bold text-lg mb-5">
            Sales — Last 6 Months
          </h3>

          <div className="h-64 flex items-end gap-3">
            {monthly.map((item) => {
              const max = Math.max(
                ...monthly.map(
                  (x) => x.value
                ),
                1
              );

              const height =
                item.value > 0
                  ? Math.max(
                      (item.value /
                        max) *
                        100,
                      5
                    )
                  : 4;

              return (
                <div
                  key={item.label}
                  className="flex-1 h-full flex flex-col justify-end items-center gap-2"
                >
                  <div className="text-[10px] text-gray-500">
                    {item.value
                      ? money(
                          item.value
                        )
                      : ''}
                  </div>

                  <div
                    className="w-full max-w-12 bg-primary rounded-t"
                    style={{
                      height: `${height}%`,
                    }}
                  />

                  <div className="text-xs text-gray-500">
                    {item.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-xl border p-5">
          <h3 className="font-bold text-lg mb-5">
            Order Status
          </h3>

          <div className="space-y-4">
            {statusCounts.map(
              (item) => {
                const percentage =
                  orders.length > 0
                    ? (item.count /
                        orders.length) *
                      100
                    : 0;

                return (
                  <div
                    key={item.status}
                  >
                    <div className="flex justify-between text-sm mb-1">
                      <span>
                        {item.status}
                      </span>

                      <span className="font-medium">
                        {item.count}
                      </span>
                    </div>

                    <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full"
                        style={{
                          width: `${percentage}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              }
            )}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border p-5 mt-6">
        <h3 className="font-bold text-lg mb-2">
          Revenue Calculation
        </h3>

        <p className="text-sm text-gray-600">
          Realized Revenue শুধু{' '}
          <strong>
            Delivered
          </strong>{' '}
          orders থেকে হিসাব করা হচ্ছে। Cancelled,
          Pending বা Processing orders-কে
          completed revenue হিসেবে ধরা হচ্ছে না।
        </p>
      </div>
    </div>
  );
}

/* =========================================================
   INTEGRATION SETUP
========================================================= */

function IntegrationSettingsView() {
  return (
    <div className="space-y-6">
      <AdminSettingsCenter />
      <AdminIntegrationCenter />
      <OrderManagementIntegrationCenter />
    </div>
  );
}

/* =========================================================
   HOMEPAGE COMBO OFFER SETTINGS
========================================================= */

function HomepageComboSettingsView() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    combo_offer_enabled: true,
    combo_offer_badge: 'Combo Offer',
    combo_offer_title: 'একসাথে যত্ন, একসাথে সাশ্রয়',
    combo_offer_description: 'চুল ও ত্বকের যত্নের জন্য বেছে নিন আমাদের বিশেষ Combo Collection।',
    combo_offer_original_price: '1600',
    combo_offer_price: '1200',
    combo_offer_image_url: '',
    combo_offer_button_text: 'Combo Collection দেখুন',
    combo_offer_button_link: '/shop',
  });

  useEffect(() => {
    getSettings()
      .then((settings) => {
        setForm({
          combo_offer_enabled: settings.combo_offer_enabled !== false,
          combo_offer_badge: settings.combo_offer_badge || 'Combo Offer',
          combo_offer_title: settings.combo_offer_title || 'একসাথে যত্ন, একসাথে সাশ্রয়',
          combo_offer_description: settings.combo_offer_description || 'চুল ও ত্বকের যত্নের জন্য বেছে নিন আমাদের বিশেষ Combo Collection।',
          combo_offer_original_price: String(settings.combo_offer_original_price ?? 1600),
          combo_offer_price: String(settings.combo_offer_price ?? 1200),
          combo_offer_image_url: settings.combo_offer_image_url || '',
          combo_offer_button_text: settings.combo_offer_button_text || 'Combo Collection দেখুন',
          combo_offer_button_link: settings.combo_offer_button_link || '/shop',
        });
      })
      .catch((err: any) => setError(err.message || 'Settings load failed.'))
      .finally(() => setLoading(false));
  }, []);

  const setField = (key: keyof typeof form, value: string | boolean) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const save = async () => {
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const original = Number(form.combo_offer_original_price) || 0;
      const price = Number(form.combo_offer_price) || 0;
      if (original < 0 || price < 0) throw new Error('Price cannot be negative.');
      await updateSettings({
        combo_offer_enabled: form.combo_offer_enabled,
        combo_offer_badge: form.combo_offer_badge.trim(),
        combo_offer_title: form.combo_offer_title.trim(),
        combo_offer_description: form.combo_offer_description.trim(),
        combo_offer_original_price: original,
        combo_offer_price: price,
        combo_offer_image_url: form.combo_offer_image_url.trim() || null,
        combo_offer_button_text: form.combo_offer_button_text.trim(),
        combo_offer_button_link: form.combo_offer_button_link.trim() || '/shop',
      });
      setMessage('Homepage Combo Offer settings saved successfully.');
    } catch (err: any) {
      setError(err.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const uploadComboImage = async (file: File) => {
    setUploading(true);
    setMessage('');
    setError('');
    try {
      const url = await uploadImage(file, 'banners');
      setField('combo_offer_image_url', url);
      setMessage('Image uploaded. Click Save Changes to apply it.');
    } catch (err: any) {
      setError(err.message || 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  };

  if (loading) return <LoadingBox />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Homepage Combo Offer"
        description="Control the Combo Offer section shown on the homepage."
      />

      {message && <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">{message}</div>}
      {error && <ErrorBox error={error} />}

      <div className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6 space-y-6">
        <div className="flex items-center justify-between gap-4 rounded-lg bg-gray-50 p-4">
          <div>
            <h3 className="font-semibold text-gray-900">Show Combo Offer</h3>
            <p className="text-xs text-gray-500 mt-1">Turn the homepage Combo Offer section on or off.</p>
          </div>
          <label className="relative inline-flex cursor-pointer items-center">
            <input type="checkbox" className="sr-only peer" checked={form.combo_offer_enabled} onChange={(e) => setField('combo_offer_enabled', e.target.checked)} />
            <div className="h-6 w-11 rounded-full bg-gray-300 peer-checked:bg-primary after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-full" />
          </label>
        </div>

        <div className="grid md:grid-cols-2 gap-5">
          <Input label="Badge / Label" value={form.combo_offer_badge} onChange={(v) => setField('combo_offer_badge', v)} />
          <Input label="Button Text" value={form.combo_offer_button_text} onChange={(v) => setField('combo_offer_button_text', v)} />
        </div>

        <Input label="Title" value={form.combo_offer_title} onChange={(v) => setField('combo_offer_title', v)} />
        <TextArea label="Description" value={form.combo_offer_description} onChange={(v) => setField('combo_offer_description', v)} />

        <div className="grid sm:grid-cols-2 gap-5">
          <Input label="Original Price" type="number" value={form.combo_offer_original_price} onChange={(v) => setField('combo_offer_original_price', v)} />
          <Input label="Combo Price" type="number" value={form.combo_offer_price} onChange={(v) => setField('combo_offer_price', v)} />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1.5">Button Link</label>
          <input value={form.combo_offer_button_link} onChange={(e) => setField('combo_offer_button_link', e.target.value)} placeholder="/shop or /category/slug" className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1.5">Combo Image</label>
          <p className="mb-2 text-xs text-gray-500">Recommended image size: 1200 × 600 px (landscape, 2:1).</p>
          <div className="grid lg:grid-cols-[220px_1fr] gap-4 items-start">
            <div className="aspect-[4/3] overflow-hidden rounded-xl border bg-gray-50">
              {form.combo_offer_image_url ? <img src={form.combo_offer_image_url} alt="Combo offer preview" className="h-full w-full object-cover" /> : <div className="h-full flex items-center justify-center text-sm text-gray-400">No custom image</div>}
            </div>
            <div className="space-y-3">
              <input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) uploadComboImage(file); }} className="block w-full text-sm" disabled={uploading} />
              {uploading && <p className="text-xs text-gray-500">Uploading image...</p>}
              <Input label="Or Image URL" value={form.combo_offer_image_url} onChange={(v) => setField('combo_offer_image_url', v)} />
              <p className="text-xs text-gray-500">Maximum upload size: 5MB.</p>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button onClick={save} disabled={saving || uploading} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-primary-dark disabled:opacity-60">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   CONTACT MESSAGES
========================================================= */

function ContactMessagesView() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const { data, error: queryError } = await supabase
        .from('messages')
        .select('id,name,email,message,created_at')
        .order('created_at', { ascending: false });
      if (queryError) throw queryError;
      setItems(data || []);
    } catch (err: any) {
      setError(err?.message || 'Contact messages load করা যায়নি।');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter((item) =>
      [item.name, item.email, item.message]
        .some((value) => String(value || '').toLowerCase().includes(term))
    );
  }, [items, search]);

  return (
    <div>
      <PageHeader
        title="Contact Messages"
        description="ওয়েবসাইটের Contact Form থেকে পাঠানো কাস্টমারদের সব মেসেজ এখানে দেখা যাবে।"
        action={
          <button onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border bg-white px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      <ErrorBox error={error} retry={load} />

      <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="নাম, ইমেইল বা মেসেজ দিয়ে খুঁজুন..."
          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
        <div className="text-sm text-gray-500">
          {filteredItems.length} of {items.length} messages
        </div>
      </div>

      {loading ? <LoadingBox /> : (
        <div className="space-y-3">
          {filteredItems.map((item) => (
            <article key={item.id} className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <h3 className="font-semibold text-gray-900 break-words">{item.name || 'নাম দেওয়া হয়নি'}</h3>
                  {item.email ? (
                    <a href={`mailto:${item.email}`} className="mt-1 inline-flex max-w-full items-center gap-1.5 break-all text-sm text-primary hover:underline">
                      <Mail className="h-4 w-4 shrink-0" />
                      {item.email}
                    </a>
                  ) : (
                    <p className="mt-1 text-sm text-gray-400">ইমেইল দেওয়া হয়নি</p>
                  )}
                </div>
                <time className="shrink-0 text-xs text-gray-500">{dateTime(item.created_at)}</time>
              </div>
              <div className="mt-4 whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-sm leading-6 text-gray-700">
                {item.message || 'কোনো মেসেজ নেই'}
              </div>
            </article>
          ))}
          {!filteredItems.length && (
            <div className="rounded-xl border border-dashed bg-white p-10 text-center text-sm text-gray-500">
              {items.length ? 'এই সার্চের সঙ্গে মিলে এমন কোনো মেসেজ পাওয়া যায়নি।' : 'এখনো কোনো Contact Message আসেনি।'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* =========================================================
   QUICK RESPONSES
========================================================= */

function QuickResponsesView() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    const { data, error } = await supabase
      .from('chat_quick_replies')
      .select('id,title,message,media_url,created_at,updated_at')
      .order('created_at', { ascending: false });
    if (error) setError(error.message);
    setItems(data || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const reset = () => {
    setTitle('');
    setMessage('');
    setImage(null);
    setEditingId(null);
  };

  const save = async () => {
    if (!title.trim() && !message.trim()) {
      setError('Title অথবা message দিতে হবে।');
      return;
    }
    setSaving(true);
    setError('');
    try {
      let mediaUrl: string | null = null;
      if (image) {
        if (image.size > 5 * 1024 * 1024) throw new Error('Image size must be 5MB or less.');
        const safeName = image.name.replace(/[^a-zA-Z0-9._-]/g, '-');
        const path = 'saved/' + crypto.randomUUID() + '-' + safeName;
        const upload = await supabase.storage.from('chat-quick-replies').upload(path, image, { contentType: image.type, upsert: false });
        if (upload.error) throw upload.error;
        mediaUrl = supabase.storage.from('chat-quick-replies').getPublicUrl(path).data.publicUrl;
      }

      const payload: any = {
        title: title.trim() || message.trim().slice(0, 40) || 'Quick response',
        message: message.trim() || null,
      };
      if (mediaUrl) payload.media_url = mediaUrl;

      const result = editingId
        ? await supabase.from('chat_quick_replies').update(payload).eq('id', editingId)
        : await supabase.from('chat_quick_replies').insert(payload);
      if (result.error) throw result.error;
      reset();
      await load();
    } catch (err: any) {
      setError(err.message || 'Quick response save failed.');
    } finally {
      setSaving(false);
    }
  };

  const edit = (item: any) => {
    setEditingId(item.id);
    setTitle(item.title || '');
    setMessage(item.message || '');
    setImage(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const remove = async (item: any) => {
    if (!window.confirm('এই Quick Response টি delete করতে চান?')) return;
    const { error } = await supabase.from('chat_quick_replies').delete().eq('id', item.id);
    if (error) { setError(error.message); return; }
    await load();
  };

  if (loading) return <LoadingBox />;

  return (
    <div>
      <PageHeader
        title="Quick Response"
        description="Live Chat-এর জন্য বারবার ব্যবহার করা message ও picture এখানে save করে রাখুন।"
        action={<button onClick={reset} className="rounded-lg border bg-white px-4 py-2 text-sm">+ New</button>}
      />

      <ErrorBox error={error} retry={load} />

      <div className="grid xl:grid-cols-[380px_minmax(0,1fr)] gap-6 items-start">
        <div className="rounded-xl border bg-white p-5 space-y-4 xl:sticky xl:top-24">
          <div>
            <h3 className="font-semibold text-gray-900">{editingId ? 'Edit Quick Response' : 'Add Quick Response'}</h3>
            <p className="mt-1 text-xs text-gray-500">Live Chat dropdown থেকে পরে এক ক্লিকে ব্যবহার করা যাবে।</p>
          </div>
          <Input label="Title" value={title} onChange={setTitle} />
          <TextArea label="Message" value={message} onChange={setMessage} />
          <div>
            <label className="mb-1.5 block text-sm font-medium">Picture (optional)</label>
            <p className="mb-2 text-xs text-gray-500">Recommended image size: 1080 × 1080 px (square).</p>
            <input type="file" accept="image/*" onChange={(e) => setImage(e.target.files?.[0] || null)} className="block w-full text-sm" />
            {image && <p className="mt-1 text-xs text-gray-500 truncate">{image.name}</p>}
          </div>
          <div className="flex gap-2">
            <button onClick={save} disabled={saving} className="flex-1 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50">
              {saving ? 'Saving...' : editingId ? 'Update' : 'Save Quick Response'}
            </button>
            {editingId && <button onClick={reset} className="rounded-lg border px-4 py-2.5 text-sm">Cancel</button>}
          </div>
        </div>

        <div className="rounded-xl border bg-white overflow-hidden">
          <div className="border-b px-5 py-4">
            <h3 className="font-semibold">Saved Quick Responses</h3>
            <p className="mt-1 text-xs text-gray-500">{items.length} saved response{items.length === 1 ? '' : 's'}</p>
          </div>
          <div className="divide-y">
            {items.map((item) => (
              <div key={item.id} className="flex gap-4 p-4 hover:bg-gray-50">
                {item.media_url ? <img src={item.media_url} alt="" className="h-16 w-16 shrink-0 rounded-lg border object-cover" /> : <div className="h-16 w-16 shrink-0 rounded-lg bg-gray-100 flex items-center justify-center text-xs text-gray-400">No image</div>}
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-gray-900">{item.title || 'Quick response'}</div>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{item.message || 'Picture response'}</p>
                </div>
                <div className="flex shrink-0 items-start gap-1">
                  <button onClick={() => edit(item)} title="Edit" className="rounded-lg border p-2 text-gray-600 hover:bg-white"><Edit className="h-4 w-4" /></button>
                  <button onClick={() => remove(item)} title="Delete" className="rounded-lg border p-2 text-red-600 hover:bg-white"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            ))}
            {!items.length && <EmptyState text="এখনো কোনো Quick Response save করা হয়নি।" />}
          </div>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   PLACEHOLDER
========================================================= */

function PlaceholderView({
  title,
  description,
  icon: Icon,
}: {
  title: string;
  description: string;
  icon: any;
}) {
  return (
    <div>
      <PageHeader title={title} />

      <div className="bg-white rounded-xl border p-10 text-center">
        <div className="w-14 h-14 mx-auto rounded-full bg-primary/10 text-primary flex items-center justify-center">
          <Icon className="w-7 h-7" />
        </div>

        <h3 className="font-bold text-xl mt-4">
          {title}
        </h3>

        <p className="text-gray-500 max-w-xl mx-auto mt-2 text-sm">
          {description}
        </p>

        <div className="mt-5 inline-flex items-center gap-2 text-xs text-gray-400">
          <Settings className="w-4 h-4" />
          Database configuration required
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   FORM COMPONENTS
========================================================= */

function Input({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (
    value: string
  ) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="block text-sm font-medium mb-1.5">
        {label}

        {required && (
          <span className="text-red-500 ml-1">
            *
          </span>
        )}
      </label>

      <input
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={(e) =>
          onChange(
            e.target.value
          )
        }
        required={required}
        className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
      />
    </div>
  );
}

function TextArea({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (
    value: string
  ) => void;
}) {
  return (
    <div>
      <label className="block text-sm font-medium mb-1.5">
        {label}
      </label>

      <textarea
        value={value}
        onChange={(e) =>
          onChange(
            e.target.value
          )
        }
        rows={4}
        className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
      />
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (
    value: string
  ) => void;
  options: {
    value: string;
    label: string;
  }[];
}) {
  return (
    <div>
      <label className="block text-sm font-medium mb-1.5">
        {label}
      </label>

      <select
        value={value}
        onChange={(e) =>
          onChange(
            e.target.value
          )
        }
        className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
      >
        {options.map(
          (option) => (
            <option
              key={option.value}
              value={option.value}
            >
              {option.label}
            </option>
          )
        )}
      </select>
    </div>
  );
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (
    checked: boolean
  ) => void;
}) {
  return (
    <label className="inline-flex items-center gap-2 cursor-pointer text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) =>
          onChange(
            e.target.checked
          )
        }
        className="w-4 h-4 accent-primary"
      />

      <span>{label}</span>
    </label>
  );
}