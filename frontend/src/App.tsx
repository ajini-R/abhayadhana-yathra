import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Loading } from './components/States';
import { SiteProvider } from './lib/SiteContext';
import Home from './pages/Home';

// Every page except Home is loaded only when visited, so the first load stays small and fast.
const About = lazy(() => import('./pages/About'));
const Projects = lazy(() => import('./pages/Projects'));
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'));
const Shelter = lazy(() => import('./pages/Shelter'));
const Plans = lazy(() => import('./pages/Plans'));
const Gallery = lazy(() => import('./pages/Gallery'));
const News = lazy(() => import('./pages/News'));
const NewsDetail = lazy(() => import('./pages/NewsDetail'));
const Donate = lazy(() => import('./pages/Donate'));
const Stories = lazy(() => import('./pages/Stories'));
const Donors = lazy(() => import('./pages/Donors'));
const TreasurerFinance = lazy(() => import('./pages/TreasurerFinance'));
const Feedback = lazy(() => import('./pages/Feedback'));
const Contact = lazy(() => import('./pages/Contact'));
const Volunteer = lazy(() => import('./pages/Volunteer'));
const VolunteerLogin = lazy(() => import('./pages/VolunteerLogin'));
const VolunteerProfile = lazy(() => import('./pages/VolunteerProfile'));
const NotFound = lazy(() => import('./pages/NotFound'));
const AdminRoutes = lazy(() => import('./admin/AdminRoutes'));

export default function App() {
  return (
    <BrowserRouter>
      <SiteProvider>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="admin/*" element={<AdminRoutes />} />
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="about" element={<About />} />
              <Route path="projects" element={<Projects />} />
              <Route path="projects/:slug" element={<ProjectDetail />} />
              <Route path="shelter" element={<Shelter />} />
              <Route path="plans" element={<Plans />} />
              <Route path="gallery" element={<Gallery />} />
              <Route path="news" element={<News />} />
              <Route path="news/:slug" element={<NewsDetail />} />
              <Route path="donate" element={<Donate />} />
              <Route path="stories" element={<Stories />} />
              <Route path="donors" element={<Donors />} />
              <Route path="finance/*" element={<TreasurerFinance />} />
              <Route path="feedback" element={<Feedback />} />
              <Route path="contact" element={<Contact />} />
              <Route path="volunteer" element={<Volunteer />} />
              <Route path="volunteer/login" element={<VolunteerLogin />} />
              <Route path="volunteer/me" element={<VolunteerProfile />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </Suspense>
      </SiteProvider>
    </BrowserRouter>
  );
}
