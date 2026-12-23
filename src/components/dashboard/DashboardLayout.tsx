import { ReactNode, lazy, Suspense } from 'react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { MobileBottomNav } from './MobileBottomNav';
import { useSidebarDrawer } from '@/hooks/useSidebarDrawer';
import { useAuth } from '@/hooks/useAuth';

const SmartChatbot = lazy(() =>
  import('@/components/chatbot/SmartChatbot').then((m) => ({ default: m.SmartChatbot }))
);

interface DashboardLayoutProps {
  children: ReactNode;
  title: string;
  isAdmin?: boolean;
}

export function DashboardLayout({ children, title, isAdmin = false }: DashboardLayoutProps) {
  const { isCollapsed, toggleCollapse } = useSidebarDrawer();
  const { user, hasFeature } = useAuth();
  const canUseAssistant = Boolean(!isAdmin && user?.role === 'student' && hasFeature('student_help_assistant'));

  return (
    <div className="min-h-screen bg-background md:pb-0 pb-20">
      {/* Desktop Sidebar */}
      <div className={`hidden md:block fixed left-0 top-0 h-screen transition-all duration-300 z-30 ${isCollapsed ? 'w-20' : 'w-64'}`}>
        <Sidebar isAdmin={isAdmin} isCollapsed={isCollapsed} onToggleCollapse={toggleCollapse} />
      </div>

      <div className={`transition-all duration-300 ${isCollapsed ? 'md:ml-20' : 'md:ml-64'}`}>
        <TopBar title={title} showMenu={false} />
        <main className="p-3 sm:p-4 md:p-6">
          {children}
        </main>
      </div>
      
      {/* Mobile Bottom Navigation */}
      <MobileBottomNav />
      
      {canUseAssistant && (
        <Suspense fallback={null}>
          <SmartChatbot isAdmin={false} />
        </Suspense>
      )}
    </div>
  );
}
