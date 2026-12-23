import { useEffect, useState, useCallback } from 'react';
import { RefreshCw, Search, AlertTriangle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { api } from '@/lib/api';
import { AuditLogItem, PaginationMeta } from '@/types';
import { useDebounce } from '@/hooks/useDebounce';
import { formatDateTimeSafe } from '@/utils/dateUtils';
import { getErrorMessage } from '@/utils/errorHandling';

function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const err = error as { name?: string; code?: string };
  return err.name === 'CanceledError' || err.name === 'AbortError' || err.code === 'ERR_CANCELED';
}

export default function AuditLogsView() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalLogs, setTotalLogs] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 300);
  const [actionFilter, setActionFilter] = useState('ALL');

  const fetchLogs = useCallback(async (targetPage: number, signal?: AbortSignal) => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const params: { organizationId?: string; action?: string; search?: string; page?: number; limit?: number } = { page: targetPage, limit: 25 };
      if (actionFilter !== 'ALL') params.action = actionFilter;
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim();

      const res = await api.get<{
        success: boolean;
        data: { logs: AuditLogItem[]; pagination?: PaginationMeta } | AuditLogItem[];
      }>('/super-admin/audit-logs', { params, signal });
      if (signal?.aborted) return;
      if (res.data?.success && res.data.data) {
        if (Array.isArray(res.data.data)) {
          setLogs(res.data.data);
          setTotalLogs(res.data.data.length);
          setTotalPages(1);
        } else if (res.data.data.logs) {
          setLogs(res.data.data.logs);
          if (res.data.data.pagination) {
            setTotalPages(res.data.data.pagination.totalPages || 1);
            setTotalLogs(res.data.data.pagination.total || res.data.data.logs.length);
          }
        }
      }
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) return;
      console.error('Failed to fetch audit logs:', error);
      setLoadError(getErrorMessage(error, 'Failed to load compliance audit logs.'));
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, [actionFilter, debouncedSearch]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, actionFilter]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchLogs(page, controller.signal);
    return () => controller.abort();
  }, [page, fetchLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Platform Compliance Audit Logs</h1>
          <p className="text-sm text-muted-foreground">
            Immutable audit trails of critical administrative actions and tenant events ({totalLogs} Total Records).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => fetchLogs(page)} disabled={isLoading}>
          <RefreshCw className={`w-4 h-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh Logs
        </Button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
          <Input
            placeholder="Search by actor, action, or entity..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 bg-card"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="w-full sm:w-auto h-10 px-3 rounded-md bg-card border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="ALL">All Actions</option>
          <option value="LOGIN">LOGIN</option>
          <option value="UPDATE_STATUS">UPDATE_STATUS</option>
          <option value="ASSIGN_ROLE">ASSIGN_ROLE</option>
          <option value="CREATE_EXPENSE">CREATE_EXPENSE</option>
          <option value="SECURITY_UNLOCK">SECURITY_UNLOCK</option>
          <option value="REFUND_PAYMENT">REFUND_PAYMENT</option>
        </select>
      </div>

      <Card className="border-border/60 overflow-hidden">
        <CardContent className="p-0">
          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-border/50">
            {isLoading ? (
              <div className="p-4">
                <InlineSkeletonList rows={5} />
              </div>
            ) : loadError ? (
              <div className="text-center py-10 px-4 space-y-3 text-sm">
                <AlertTriangle className="w-7 h-7 text-destructive mx-auto" />
                <p className="text-destructive font-medium">{loadError}</p>
                <Button variant="outline" size="sm" onClick={() => fetchLogs(page)}>
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
                </Button>
              </div>
            ) : logs.length === 0 ? (
              <div className="text-center py-10 px-4 text-sm text-muted-foreground">
                No compliance audit records found.
              </div>
            ) : (
              logs.map((log) => (
                <div key={log._id} className="p-4 space-y-2 text-xs content-visibility-auto">
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                      {log.action}
                    </Badge>
                    <span className="text-muted-foreground font-mono text-[11px] text-right">
                      {formatDateTimeSafe(log.timestamp || (log as { createdAt?: string }).createdAt)}
                    </span>
                  </div>
                  <div>
                    <div className="font-medium text-foreground">{log.actorName || 'System'}</div>
                    {log.actorEmail && (
                      <div className="text-[11px] text-muted-foreground font-mono break-all">
                        {log.actorEmail}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
                    <span className="font-medium text-foreground">Entity: {log.entityType}</span>
                    <span className="font-mono">IP: {log.ipAddress || '127.0.0.1'}</span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-secondary/40 text-muted-foreground text-xs uppercase border-b border-border/50">
                <tr>
                  <th className="p-4">Timestamp</th>
                  <th className="p-4">Actor</th>
                  <th className="p-4">Action</th>
                  <th className="p-4">Entity</th>
                  <th className="p-4">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="p-6">
                      <InlineSkeletonList rows={5} />
                    </td>
                  </tr>
                ) : loadError ? (
                  <tr>
                    <td colSpan={5} className="text-center py-12 px-4 text-sm">
                      <div className="space-y-3">
                        <AlertTriangle className="w-7 h-7 text-destructive mx-auto" />
                        <p className="text-destructive font-medium">{loadError}</p>
                        <Button variant="outline" size="sm" onClick={() => fetchLogs(page)}>
                          <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
                        </Button>
                      </div>
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-12 text-sm text-muted-foreground">
                      No compliance audit records found.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log._id} className="hover:bg-secondary/20 transition-colors text-xs content-visibility-auto">
                      <td className="p-4 text-muted-foreground font-mono">
                        {formatDateTimeSafe(log.timestamp || (log as { createdAt?: string }).createdAt)}
                      </td>
                      <td className="p-4 font-medium text-foreground">
                        {log.actorName || 'System'}
                        <span className="text-[11px] text-muted-foreground block font-mono">{log.actorEmail}</span>
                      </td>
                      <td className="p-4">
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {log.action}
                        </Badge>
                      </td>
                      <td className="p-4 font-medium text-foreground">
                        {log.entityType}
                      </td>
                      <td className="p-4 text-muted-foreground font-mono">
                        {log.ipAddress || '127.0.0.1'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Server-Side Pagination Controls */}
          {totalPages > 1 && (
            <div className="p-4 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground text-center sm:text-left">
                Showing Page {page} of {totalPages} ({totalLogs} total events)
              </span>
              <Pagination className="w-auto mx-0">
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className={page === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                    />
                  </PaginationItem>
                  <PaginationItem>
                    <PaginationNext
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className={page === totalPages ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

