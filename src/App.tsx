import { Suspense, lazy } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './lib/auth';
import Layout from './components/Layout';

const HomePage = lazy(() => import('./pages/HomePage'));
const MoviePage = lazy(() => import('./pages/MoviePage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const GalleryPage = lazy(() => import('./pages/GalleryPage'));
const PosterPage = lazy(() => import('./pages/PosterPage'));
const QuotesPage = lazy(() => import('./pages/QuotesPage'));
const AnalysesPage = lazy(() => import('./pages/AnalysesPage'));
const AnalysisDetailPage = lazy(() => import('./pages/AnalysisDetailPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));

function RouteFallback() {
  return (
    <div style={{ padding: '80px 20px', textAlign: 'center', color: 'var(--ink-dim)' }}>
      正在加载页面…
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/daily/:id" element={<MoviePage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/gallery" element={<GalleryPage />} />
              <Route path="/gallery/:id" element={<PosterPage />} />
              <Route path="/quotes" element={<QuotesPage />} />
              <Route path="/analyses" element={<AnalysesPage />} />
              <Route path="/analyses/:id" element={<AnalysisDetailPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </HashRouter>
    </AuthProvider>
  );
}
