import { useMemo, memo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useHostel } from '@/contexts/HostelContext';
import { api } from '@/lib/api';
import { SidebarNavItem } from './SidebarNavItem';
import { ADMIN_NAV_LINKS } from './adminNavLinks';
import { isWardenOnlyRole } from '@/utils/financialMask';

export interface SidebarNavigationProps {
  isCollapsed?: boolean;
  onNavigate?: () => void;
}

function SidebarNavigationInner({ isCollapsed = false, onNavigate }: SidebarNavigationProps) {
  const { user, isAdmin, isWarden, hasFeature } = useAuth();
  const { selectedHostel } = useHostel();
  const canViewAlerts = !!(user && (isAdmin || isWarden || user.role === 'warden'));
  const scopeKey = user?.organizationId || user?.id || 'anon';

  const { data: alertCount = 0 } = useQuery({
    queryKey: ['adminAlertsCount', scopeKey, selectedHostel || 'All'],
    queryFn: async ({ signal }) => {
      const response = await api.get('/students/alerts/count', {
        params: { hostel: selectedHostel },
        signal,
      });
      if (response.data?.success) {
        return Number(response.data?.data?.count ?? response.data?.count ?? 0);
      }
      return 0;
    },
    staleTime: 60 * 1000,
    enabled: canViewAlerts,
  });

  // Only recompute when hasFeature or role changes
  const isWardenUser = isWardenOnlyRole(user, isAdmin, isWarden);
  const visibleLinks = useMemo(() =>
    ADMIN_NAV_LINKS.filter((link) => {
      if (isWardenUser && !link.allowWarden) return false;
      if (!('featureKey' in link) || !link.featureKey) return true;
      return hasFeature(link.featureKey);
    }),
  [hasFeature, isWardenUser]);

  return (
    <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto custom-scrollbar">
      {visibleLinks.map((link) => {
        const isAlertLink = link.to === '/admin/alerts';
        return (
          <SidebarNavItem
            key={link.to}
            to={link.to}
            icon={link.icon}
            label={link.label}
            isCollapsed={isCollapsed}
            badgeCount={isAlertLink ? alertCount : undefined}
            onNavigate={onNavigate}
          />
        );
      })}
    </nav>
  );
}

// Wrap in memo — sidebar nav should not re-render when layout toggles mobile drawer
export const SidebarNavigation = memo(SidebarNavigationInner);
