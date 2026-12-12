import { lazy, Suspense } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import ScrollToTop from '@/components/ScrollToTop';
import DynamicSectionNavigator from '@/components/DynamicSectionNavigator';
import { AuthProvider } from '@/hooks/useAuth';
import { queryClient } from '@/lib/queryClient';
import ProtectedRoute from '@/components/ProtectedRoute';
import { IS_OFFLINE_PREVIEW } from '@/lib/auth/offlinePreview';
import { isBitoPreviewOrigin } from '@/lib/auth/previewSso';

const AuthPage = lazy(() => import('@/pages/AuthPage'));
const AuthRecoveryPage = lazy(() => import('@/pages/AuthRecoveryPage'));
const PasskeyAccessPage = lazy(() => import('@/pages/PasskeyAccessPage'));
const PreviewAuthBridgePage = lazy(() => import('@/pages/PreviewAuthBridgePage'));
const OAuthConsentPage = lazy(() => import('@/pages/OAuthConsentPage'));
const CrmProtectedApp = lazy(() => import('@/CrmProtectedApp'));
const MatchingHttpsSessionReview = lazy(() => import('@/pages/review/MatchingHttpsSessionReview'));
const MatchingReadPilot = lazy(() => import('@/pages/review/MatchingReadPilot'));

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center p-8 text-sm text-muted-foreground">
      Laden…
    </div>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner />
      <BrowserRouter>
        <ScrollToTop />
        <DynamicSectionNavigator />
        <AuthProvider>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/auth" element={IS_OFFLINE_PREVIEW ? <Navigate to="/" replace /> : isBitoPreviewOrigin(window.location.origin) ? <PasskeyAccessPage /> : <AuthPage />} />
              <Route path="/auth/preview-bridge" element={IS_OFFLINE_PREVIEW ? <Navigate to="/" replace /> : <PreviewAuthBridgePage />} />
              <Route path="/auth/herstel" element={IS_OFFLINE_PREVIEW ? <Navigate to="/" replace /> : <AuthRecoveryPage />} />
              <Route path="/.lovable/oauth/consent" element={<OAuthConsentPage />} />
              {isBitoPreviewOrigin(window.location.origin) && !IS_OFFLINE_PREVIEW && (
                <><Route path="/review/matching-https-session" element={<ProtectedRoute vereistAdmin><MatchingHttpsSessionReview /></ProtectedRoute>} /><Route path="/review/matching-read" element={<ProtectedRoute vereistAdmin><MatchingReadPilot /></ProtectedRoute>} /></>
              )}
              <Route
                path="*"
                element={
                  <ProtectedRoute>
                    <CrmProtectedApp />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
