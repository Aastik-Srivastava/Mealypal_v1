import { useState } from 'react';
import { Outlet } from 'react-router-dom';

import Sidebar from '@/components/layout/Sidebar';
import Topbar from '@/components/layout/Topbar';

export default function AppLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#F7F9F6] text-[#1A1A1A]">
      {/* Desktop sidebar (always visible) */}
      <div className="hidden md:fixed md:inset-y-0 md:left-0 md:flex md:w-64">
        <Sidebar />
      </div>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-[#1C3A2A]/40 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64">
            <Sidebar onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      {/* Content */}
      <div className="flex min-h-screen flex-col md:pl-64">
        <Topbar onMenuToggle={() => setDrawerOpen(true)} />
        <main className="flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
