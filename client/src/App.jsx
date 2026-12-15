import { Routes, Route, Navigate } from 'react-router-dom';
import StorefrontPage from './pages/StorefrontPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import InfoPage from './pages/InfoPage.jsx';

export default function App() {
  return (
    <Routes>
      {/* Main & Products */}
      <Route path="/" element={<StorefrontPage pageMode="home" />} />
      <Route path="/products" element={<StorefrontPage pageMode="products" />} />

      {/* Direct SEO Sub-directories: Golden Spatula */}
      <Route
        path="/golden-spatula"
        element={<StorefrontPage pageMode="products" initialTab="golden_spatula" />}
      />
      <Route
        path="/gs"
        element={<StorefrontPage pageMode="products" initialTab="golden_spatula" />}
      />

      {/* Direct SEO Sub-directories: TFT */}
      <Route
        path="/tft"
        element={<StorefrontPage pageMode="products" initialTab="tft" />}
      />

      {/* Direct SEO Sub-directories: Roblox + 3 Services */}
      <Route
        path="/roblox"
        element={<StorefrontPage pageMode="products" initialTab="roblox" initialRobloxService="accounts" />}
      />
      <Route
        path="/roblox/accounts"
        element={<StorefrontPage pageMode="products" initialTab="roblox" initialRobloxService="accounts" />}
      />
      <Route
        path="/rb-accounts"
        element={<StorefrontPage pageMode="products" initialTab="roblox" initialRobloxService="accounts" />}
      />
      <Route
        path="/roblox/topup"
        element={<StorefrontPage pageMode="products" initialTab="roblox" initialRobloxService="robux" />}
      />
      <Route
        path="/topup"
        element={<StorefrontPage pageMode="products" initialTab="roblox" initialRobloxService="robux" />}
      />
      <Route
        path="/rb-topup"
        element={<StorefrontPage pageMode="products" initialTab="roblox" initialRobloxService="robux" />}
      />
      <Route
        path="/roblox/gamepass"
        element={<StorefrontPage pageMode="products" initialTab="roblox" initialRobloxService="gamepass" />}
      />
      <Route
        path="/rb-gamepass"
        element={<StorefrontPage pageMode="products" initialTab="roblox" initialRobloxService="gamepass" />}
      />

      {/* Info & Blog */}
      <Route path="/events" element={<InfoPage section="events" />} />
      <Route path="/articles" element={<InfoPage section="articles" />} />
      <Route path="/how-to-buy" element={<InfoPage section="how_to_buy" />} />

      {/* Customer Account */}
      <Route path="/account" element={<AccountPage section="overview" />} />
      <Route path="/account/topup" element={<AccountPage section="topup" />} />
      <Route path="/account/history" element={<AccountPage section="history" />} />
      <Route path="/account/topup-history" element={<AccountPage section="topup_history" />} />
      <Route path="/account/settings" element={<AccountPage section="settings" />} />

      {/* Admin */}
      <Route path="/admin" element={<AdminPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
