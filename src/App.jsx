import './App.css'
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Route, Routes, useLocation } from 'react-router-dom';
import MobileBottomNav from '@/components/grades/MobileBottomNav';
import { setupIframeMessaging } from './lib/iframe-messaging';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import LoginScreen from '@/components/LoginScreen';
import PatchNotesPopup from '@/components/PatchNotesPopup';
import AuthScreen from '@/components/auth/AuthScreen';
import AccountScreen from '@/components/auth/AccountScreen';

const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

setupIframeMessaging();

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

const AuthenticatedApp = () => {
  const location = useLocation();
  const hasMobileNav = ['/Insights', '/Statistics', '/Lab'].includes(location.pathname);
  const { user, isLoadingAuth, isLoadingPublicSettings, authError, isAuthenticated } = useAuth();
  const authMode = location.pathname.slice(1);

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (['login', 'register', 'verify-email', 'forgot-password', 'reset-password'].includes(authMode)) {
    return <AuthScreen key={authMode} mode={authMode} />;
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    }
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  if (location.pathname === '/account') return <AccountScreen />;

  // Render the main app
  return (
    <>
      <LayoutWrapper currentPageName={mainPageKey}>
        <div className={hasMobileNav ? 'mobile-navigation-page mobile-navigation-secondary' : undefined}>
        <Routes>
          <Route path="/" element={<MainPage />} />
          {Object.entries(Pages).map(([path, Page]) => (
            <Route key={path} path={`/${path}`} element={<Page />} />
          ))}
          <Route path="*" element={<PageNotFound />} />
        </Routes>
        {hasMobileNav && <MobileBottomNav />}
        </div>
      </LayoutWrapper>
      {user?.id && <PatchNotesPopup key={user.id} userId={user.id} />}
    </>
  );
};


function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <NavigationTracker />
          <AuthenticatedApp />
        </Router>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App
