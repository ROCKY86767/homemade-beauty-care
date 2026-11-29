import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { BrowserRouter, Routes, Route, useNavigate, useLocation } from 'react-router-dom';

import ScrollToTop from '@/components/ScrollToTop';
import { CartProvider } from '@/lib/cart-context';

import Header from '@/components/Header';
import Footer from '@/components/Footer';
import MobileNav from '@/components/MobileNav';
import LiveChat from '@/components/LiveChat';
import WhatsAppButton from '@/components/WhatsAppButton';
import Analytics from '@/components/Analytics';
import { getSettings, subscribeToSettings } from '@/lib/settings';
import type { SiteSettings } from '@/lib/types';
import HomePage from '@/pages/HomePage';
const ShopPage = lazy(() => import('@/pages/ShopPage'));
const ProductDetailPage = lazy(() => import('@/pages/ProductDetailPage'));
const HairPackLandingPage = lazy(() => import('@/pages/HairPackLandingPage'));
const CartPage = lazy(() => import('@/pages/CartPage'));
const CheckoutPage = lazy(() => import('@/pages/CheckoutPage'));
const OrderSuccessPage = lazy(() => import('@/pages/OrderSuccessPage'));
const OrderTrackingPage = lazy(() => import('@/pages/OrderTrackingPage'));
const MyOrdersPage = lazy(() => import('@/pages/MyOrdersPage'));
const AboutPage = lazy(() => import('@/pages/AboutPage'));
const ContactPage = lazy(() => import('@/pages/ContactPage'));
const WishlistPage = lazy(() => import('@/pages/WishlistPage'));
const AccountPage = lazy(() => import('@/pages/AccountPage'));
const SavedAddressPage = lazy(() => import('@/pages/SavedAddressPage'));
const ReturnsRefundsPage = lazy(() => import('@/pages/ReturnsRefundsPage'));
const DeliveryInformationPage = lazy(() => import('@/pages/DeliveryInformationPage'));
const PrivacyPolicyPage = lazy(() => import('@/pages/PrivacyPolicyPage'));
const InvoicePage = lazy(() => import('@/pages/InvoicePage'));
const AdminPage = lazy(() => import('@/pages/AdminPage'));
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage'));
const LoginPage = lazy(() => import('@/pages/LoginPage'));

function PageLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary/20 border-t-primary" />
    </div>
  );
}

function Layout({ children, settings }: { children: React.ReactNode; settings: SiteSettings | null }) {
  const location = useLocation();
  const previousPathname = useRef(location.pathname);
  const [showPageTransition, setShowPageTransition] = useState(false);

  useLayoutEffect(() => {
    const previousPath = previousPathname.current;
    const nextPath = location.pathname;
    previousPathname.current = nextPath;

    const excludedPaths = ['/checkout', '/order-success', '/admin', '/login', '/reset-password'];
    const isExcluded = (path: string) => excludedPaths.some((excluded) =>
      path === excluded || path.startsWith(`${excluded}/`)
    );

    if (previousPath !== nextPath && !isExcluded(previousPath) && !isExcluded(nextPath)) {
      setShowPageTransition(true);
    }
  }, [location.pathname]);

  useEffect(() => {
    if (!showPageTransition) return;
    const timeout = window.setTimeout(() => setShowPageTransition(false), 1000);
    return () => window.clearTimeout(timeout);
  }, [showPageTransition]);

  const isHairPackLanding = location.pathname === '/hairpack' || location.pathname === '/hair-pack';
  const isHomePage = location.pathname === '/';
  const [homePageLoading, setHomePageLoading] = useState(isHomePage);

  useLayoutEffect(() => {
    setHomePageLoading(isHomePage);
    if (!isHomePage) return;

    const handleHomePageReady = () => setHomePageLoading(false);
    window.addEventListener('hbc:homepage-ready', handleHomePageReady);
    return () => window.removeEventListener('hbc:homepage-ready', handleHomePageReady);
  }, [isHomePage]);

  return (
    <div className={`w-full min-w-0 min-h-screen flex flex-col overflow-x-clip ${!location.pathname.startsWith('/admin') && !location.pathname.startsWith('/moderator') && !location.pathname.startsWith('/order-status-dashboard') ? 'hbc-luna-site' : ''}`}>
      {showPageTransition && (
        <div className="hbc-page-transition" aria-hidden="true">
          <div className="hbc-page-transition-brand">
            <img
              src="/new-homemade-logo.png"
              alt=""
              width="72"
              height="72"
              decoding="async"
            />
            <span className="hbc-brand-script">Homemade Beauty Care</span>
          </div>
        </div>
      )}
      {!isHairPackLanding && <Header />}
      <main className={`w-full min-w-0 min-h-[100svh] flex-1 ${isHairPackLanding ? '' : 'pb-16 lg:pb-0'}`}>
        <Suspense fallback={<PageLoader />}>{children}</Suspense>
      </main>
      {!isHairPackLanding && <Footer hidden={isHomePage && homePageLoading} waitForSettings={isHomePage} />}
      {!isHairPackLanding && <MobileNav />}
      <LiveChat />
      <WhatsAppButton />
    </div>
  );
}

function AppContent() {
  const [siteSettings, setSiteSettings] = useState<SiteSettings | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    getSettings().then(setSiteSettings);
    const unsubscribeSettings = subscribeToSettings(setSiteSettings);
    const handleRecovery = async () => {
      const hash = window.location.hash;
      if (!hash) return;
      const hashParams = new URLSearchParams(hash.substring(1));
      const type = hashParams.get('type');
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');

      if (type === 'recovery' && accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error) {
          console.error('Recovery session error:', error);
          return;
        }
        navigate('/reset-password', { replace: true });
      }
    };

    handleRecovery();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session) {
        navigate('/reset-password', { replace: true });
      }
    });

    return () => {
      subscription.unsubscribe();
      unsubscribeSettings();
    };
  }, [navigate]);

  const pathname = window.location.pathname;
  const isAdminArea = pathname === '/admin' || pathname.startsWith('/admin/');
  const isAuthUtilityPage = pathname === '/login' || pathname === '/reset-password';
  const showMaintenance = siteSettings?.maintenance_mode === true && !isAdminArea && !isAuthUtilityPage;

  if (showMaintenance) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cream px-6 text-center">
        <div className="max-w-lg rounded-3xl border border-brand-border bg-white p-8 sm:p-12 brand-shadow">
          <img
            src={siteSettings?.logo_url || '/new-homemade-logo.png'}
            alt={siteSettings?.brand_name || 'Homemade Beauty Care'}
            width={80}
            height={80}
            className="mx-auto h-20 w-20 object-contain"
          />
          <p className="mt-5 text-sm font-semibold uppercase tracking-[0.18em] text-primary">Maintenance Mode</p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-dark">We’ll be back soon</h1>
          <p className="mt-3 text-sm sm:text-base leading-relaxed text-gray-600">
            <span className="hbc-brand-script">{siteSettings?.brand_name || 'Homemade Beauty Care'}</span> is temporarily unavailable while we make some improvements. Please check back shortly.
          </p>
          {siteSettings?.brand_tagline_bn && (
            <p className="mt-4 text-sm font-medium text-primary">{siteSettings.brand_tagline_bn}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/admin" element={<Suspense fallback={<PageLoader />}><AdminPage /></Suspense>} />
        <Route path="/login" element={<Suspense fallback={<PageLoader />}><LoginPage /></Suspense>} />
        <Route path="/reset-password" element={<Suspense fallback={<PageLoader />}><ResetPasswordPage /></Suspense>} />
        <Route
          path="*"
          element={
            <Layout settings={siteSettings}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/shop" element={<ShopPage />} />
                <Route path="/category/:slug" element={<ShopPage />} />
                <Route path="/offers" element={<ShopPage isOffers />} />
                <Route path="/new-arrivals" element={<ShopPage isNewArrivals />} />
                <Route path="/product/:slug" element={<ProductDetailPage />} />
                <Route path="/hairpack" element={<HairPackLandingPage />} />
                <Route path="/hair-pack" element={<HairPackLandingPage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/order-success/:orderNumber" element={<OrderSuccessPage />} />
                <Route path="/track-order" element={<OrderTrackingPage />} />
                <Route path="/my-orders" element={<MyOrdersPage />} />
                <Route path="/returns-refunds" element={<ReturnsRefundsPage />} />
                <Route path="/delivery-information" element={<DeliveryInformationPage />} />
                <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
                <Route path="/invoice" element={<InvoicePage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/wishlist" element={<WishlistPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/account/address" element={<SavedAddressPage />} />
              </Routes>
            </Layout>
          }
        />
      </Routes>
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <CartProvider>
        <Analytics />
        <AppContent />
      </CartProvider>
    </BrowserRouter>
  );
}

export default App;
