import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from './AuthContext';
import AdminLayout from './AdminLayout';
import Login from './Login';
import Dashboard from './Dashboard';
import ContentList from './ContentList';
import ContentEditor from './ContentEditor';
import MediaLibrary from './MediaLibrary';
import FeedbackInbox from './FeedbackInbox';
import Impact from './Impact';
import Settings from './Settings';
import Account from './Account';
import Activity from './Activity';
import Volunteers from './Volunteers';
import Donors from './Donors';
import AdminFinance from './AdminFinance';

/** Everything under /admin. Loaded only when someone opens it, so visitors never download it. */
export default function AdminRoutes() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="login" element={<Login />} />
        <Route element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="feedback" element={<FeedbackInbox />} />
          <Route path="volunteers" element={<Volunteers />} />
          <Route path="donors" element={<Donors />} />
          <Route path="finance/*" element={<AdminFinance />} />
          <Route path="media" element={<MediaLibrary />} />
          <Route path="impact" element={<Impact />} />
          <Route path="settings" element={<Settings />} />
          <Route path="account" element={<Account />} />
          <Route path="activity" element={<Activity />} />
          <Route path=":kind" element={<ContentList />} />
          <Route path=":kind/:id" element={<ContentEditor />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
