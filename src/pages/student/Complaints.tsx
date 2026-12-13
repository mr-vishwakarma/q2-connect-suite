import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/dashboard/DashboardLayout';
import { useAuth } from '@/hooks/useAuth';
import { useStudentProfile } from '@/hooks/useStudentProfile';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'react-toastify';
import { Send, AlertCircle, RefreshCw, Search, ChevronLeft, ChevronRight, MessageSquare } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/utils/errorHandling';
import { useDebounce } from '@/hooks/useDebounce';

interface ComplaintItem {
  _id: string;
  title: string;
  description: string;
  status: string;
  adminReply?: string;
  createdAt: string;
}

interface ComplaintsResponse {
  success: boolean;
  data: ComplaintItem[];
  total: number;
  page: number;
  totalPages: number;
  limit: number;
  hasNextPage?: boolean;
  hasPrevPage?: boolean;
}

const PAGE_LIMIT = 15;

export default function Complaints() {
  const { user, profile, loading, isAdmin } = useAuth();
  const { data: studentProfile } = useStudentProfile();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 300);
  const [page, setPage] = useState(1);

  const studentHostel = studentProfile?.hostel ?? profile?.hostel ?? null;
  const scopeKey = `${user?.id || 'anon'}:${user?.organizationId || 'none'}`;

  useEffect(() => {
    if (!loading && !user) navigate('/login');
    if (!loading && isAdmin) navigate('/admin/dashboard');
  }, [user, loading, isAdmin, navigate]);

  // Reset page when filter or search changes
  useEffect(() => {
    setPage(1);
  }, [statusFilter, debouncedSearch]);

  const {
    data: complaintsPayload,
    isLoading: isFetchingComplaints,
    isFetching: isRefetching,
    isError,
    error: fetchError,
    refetch,
  } = useQuery<ComplaintsResponse>({
    queryKey: ['student-complaints', scopeKey, page, statusFilter, debouncedSearch],
    queryFn: async ({ signal }) => {
      const params: Record<string, string | number> = { page, limit: PAGE_LIMIT };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
      const res = await api.get('/complaints', { params, signal });
      return res.data;
    },
    enabled: Boolean(user && !isAdmin),
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });

  const submitMutation = useMutation({
    mutationFn: async (payload: { title: string; description: string; hostel: string | null }) => {
      const res = await api.post('/complaints', payload);
      return res.data;
    },
    onSuccess: async () => {
      toast.success('Complaint submitted successfully!');
      setTitle('');
      setDescription('');
      setPage(1);
      await queryClient.invalidateQueries({ queryKey: ['student-complaints', scopeKey] });
    },
    onError: (err) => {
      toast.error(getErrorMessage(err, 'Failed to submit complaint'));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      toast.error('Please fill in all fields');
      return;
    }
    submitMutation.mutate({
      title: title.trim(),
      description: description.trim(),
      hostel: studentHostel,
    });
  };

  if (loading) {
    return (
      <DashboardLayout title="Complaints" isAdmin={false}>
        <div className="py-8"><InlineSkeletonList rows={5} /></div>
      </DashboardLayout>
    );
  }

  const complaints = complaintsPayload?.data || [];
  const total = complaintsPayload?.total || 0;
  const totalPages = complaintsPayload?.totalPages || 0;

  return (
    <DashboardLayout title="Complaints" isAdmin={false}>
      <div className="space-y-6 animate-fade-in">
        {/* Submit Form */}
        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle className="text-foreground flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-warning" />
              Submit a Complaint
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title" className="text-foreground">Title</Label>
                <Input
                  id="title"
                  placeholder="Brief title for your complaint"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="bg-secondary border-border focus:border-primary"
                  maxLength={100}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description" className="text-foreground">Description</Label>
                <Textarea
                  id="description"
                  placeholder="Describe your complaint in detail..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="bg-secondary border-border focus:border-primary min-h-[110px]"
                  maxLength={1000}
                  required
                />
              </div>

              <Button type="submit" disabled={submitMutation.isPending} className="w-full sm:w-auto">
                {submitMutation.isPending ? 'Submitting...' : (
                  <>
                    Submit Complaint
                    <Send className="w-4 h-4 ml-2" />
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Complaints History */}
        <Card className="bg-card border-border">
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-foreground">
                Your Complaints {total > 0 ? <span className="text-xs font-normal text-muted-foreground">({total})</span> : null}
              </CardTitle>
              {isRefetching && !isFetchingComplaints && (
                <span className="text-[11px] text-muted-foreground">Refreshing...</span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'pending', 'in_progress', 'resolved', 'rejected'] as const).map((s) => (
                  <Button
                    key={s}
                    type="button"
                    size="sm"
                    variant={statusFilter === s ? 'default' : 'outline'}
                    onClick={() => setStatusFilter(s)}
                    className="h-7 px-2.5 text-xs capitalize"
                  >
                    {s === 'all' ? 'All' : s.replace('_', ' ')}
                  </Button>
                ))}
              </div>
              <div className="relative sm:w-56">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search complaints..."
                  className="pl-8 h-8 text-xs bg-secondary border-border"
                />
              </div>
            </div>
          </CardHeader>

          <CardContent>
            {isFetchingComplaints && !complaintsPayload ? (
              <InlineSkeletonList rows={4} />
            ) : isError ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-xs text-destructive">{getErrorMessage(fetchError, 'Failed to load complaints.')}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => refetch()} className="gap-1.5 text-xs">
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </Button>
              </div>
            ) : complaints.length > 0 ? (
              <div className="space-y-4">
                {complaints.map((complaint) => (
                  <div key={complaint._id} className="p-4 rounded-xl bg-secondary space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-foreground font-medium">{complaint.title}</h4>
                      <span
                        className={cn(
                          'px-3 py-1 rounded-full text-xs font-medium shrink-0',
                          complaint.status === 'resolved' && 'bg-success/20 text-success',
                          complaint.status === 'pending' && 'bg-warning/20 text-warning',
                          complaint.status === 'in_progress' && 'bg-info/20 text-info',
                          complaint.status === 'rejected' && 'bg-destructive/20 text-destructive'
                        )}
                      >
                        {complaint.status === 'in_progress'
                          ? 'In Progress'
                          : complaint.status.charAt(0).toUpperCase() + complaint.status.slice(1)}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">{complaint.description}</p>
                    {complaint.adminReply && (
                      <div className="p-2.5 rounded-lg bg-background/60 border border-border/60 text-xs text-foreground/90 flex items-start gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold text-primary">Admin Reply: </span>
                          {complaint.adminReply}
                        </div>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Submitted on {format(new Date(complaint.createdAt), 'MMM d, yyyy')}
                    </p>
                  </div>
                ))}

                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 border-t border-border/50 text-xs">
                    <span className="text-muted-foreground">
                      Page {page} of {totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="h-7 px-2.5 text-xs gap-1"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Prev
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => p + 1)}
                        className="h-7 px-2.5 text-xs gap-1"
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-center text-muted-foreground py-8 text-sm">
                No complaints submitted yet
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
