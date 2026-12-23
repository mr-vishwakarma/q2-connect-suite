import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { useEffect, useState, useCallback, useRef } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useHostel } from '@/contexts/HostelContext';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'react-toastify';
import { motion } from 'framer-motion';
import { Lightbulb, CheckCircle, Clock, XCircle, AlertCircle, RefreshCw } from 'lucide-react';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';

interface Suggestion {
  id: string;
  title: string;
  description: string;
  status: string;
  created_at: string;
  user_id: string;
}

interface SuggestionApiRecord {
  _id: string;
  title: string;
  description: string;
  status: string;
  createdAt: string;
  userId: string;
}

export default function AdminSuggestions() {
  const { user, isAdmin, isWarden, loading } = useAuth();
  const hasStaffAccess = isAdmin || isWarden;
  const { selectedHostel } = useHostel();
  const navigate = useNavigate();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalSuggestions, setTotalSuggestions] = useState(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedHostel]);

  useEffect(() => {
    if (!loading && (!user || !hasStaffAccess)) {
      navigate('/login?role=admin');
    }
  }, [user, hasStaffAccess, loading, navigate]);

  const fetchSuggestions = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setIsLoading(true);
      setLoadError(null);
      const { data } = await api.get('/suggestions', {
        params: {
          hostel: selectedHostel,
          page: currentPage,
          limit: 20,
        },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      const mappedSuggestions = (data?.data || []).map((s: SuggestionApiRecord) => ({
        id: s._id,
        title: s.title,
        description: s.description,
        status: s.status,
        created_at: s.createdAt,
        user_id: s.userId,
      }));

      setSuggestions(mappedSuggestions);
      setTotalPages(data?.totalPages || 1);
      setTotalSuggestions(data?.total || 0);
    } catch (error) {
      if (axios.isCancel(error) || controller.signal.aborted) return;
      console.error('Error fetching suggestions:', error);
      setLoadError('Failed to fetch suggestions. Please try again.');
      toast.error('Failed to fetch suggestions');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [selectedHostel, currentPage]);

  useEffect(() => {
    if (user && hasStaffAccess) {
      fetchSuggestions();
    }
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [user, hasStaffAccess, fetchSuggestions]);

  const updateStatus = async (id: string, status: string) => {
    try {
      await api.put(`/suggestions/${id}`, { status });
      toast.success(`Suggestion marked as ${status}`);
      fetchSuggestions();
    } catch (error) {
      console.error('Error updating suggestion:', error);
      toast.error('Failed to update suggestion');
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'implemented':
        return <Badge className="bg-green-500/20 text-green-400 border-green-500/30">Implemented</Badge>;
      case 'reviewed':
        return <Badge className="bg-yellow-500/20 text-yellow-400 border-yellow-500/30">Under Review</Badge>;
      case 'in_progress':
        return <Badge className="bg-blue-500/20 text-blue-400 border-blue-500/30">In Progress</Badge>;
      case 'rejected':
        return <Badge className="bg-red-500/20 text-red-400 border-red-500/30">Rejected</Badge>;
      default:
        return <Badge className="bg-primary/20 text-primary border-primary/30">Pending</Badge>;
    }
  };

  if (loading || isLoading) {
    return (
      <div className="py-8">
        <InlineSkeletonList rows={5} />
      </div>
    );
  }

  if (loadError) {
    return (
      <Card className="border-destructive/30 bg-destructive/5">
        <CardContent className="py-12 flex flex-col items-center justify-center gap-3 text-center">
          <AlertCircle className="w-10 h-10 text-destructive" />
          <p className="text-sm text-destructive">{loadError}</p>
          <Button type="button" variant="outline" size="sm" onClick={fetchSuggestions} className="gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg sm:text-xl font-bold text-foreground">
          All Suggestions - {selectedHostel}
        </h2>
        <Badge variant="outline" className="text-primary border-primary w-fit">
          {totalSuggestions} Total
        </Badge>
      </div>

      <div className="space-y-3 sm:space-y-4">
        {suggestions.length > 0 ? (
          suggestions.map((suggestion, index) => (
            <motion.div
              key={suggestion.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
            >
              <Card className="bg-card border-border hover:border-primary/30 transition-colors">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
                        <Lightbulb className="w-5 h-5 text-primary" />
                      </div>
                      <div>
                        <CardTitle className="text-foreground text-lg">{suggestion.title}</CardTitle>
                        <p className="text-xs text-muted-foreground">
                          {new Date(suggestion.created_at).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    {getStatusBadge(suggestion.status || 'pending')}
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground mb-4">{suggestion.description}</p>
                  {suggestion.status !== 'implemented' && suggestion.status !== 'rejected' && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => updateStatus(suggestion.id, 'reviewed')}
                        className="text-yellow-400 border-yellow-400/30 hover:bg-yellow-400/10"
                      >
                        <Clock className="w-4 h-4 mr-1" />
                        Under Review
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => updateStatus(suggestion.id, 'in_progress')}
                        className="text-blue-400 border-blue-400/30 hover:bg-blue-400/10"
                      >
                        <Clock className="w-4 h-4 mr-1" />
                        In Progress
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => updateStatus(suggestion.id, 'implemented')}
                        className="text-green-400 border-green-400/30 hover:bg-green-400/10"
                      >
                        <CheckCircle className="w-4 h-4 mr-1" />
                        Implemented
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => updateStatus(suggestion.id, 'rejected')}
                        className="text-red-400 border-red-400/30 hover:bg-red-400/10"
                      >
                        <XCircle className="w-4 h-4 mr-1" />
                        Reject
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          ))
        ) : (
          <Card className="bg-card border-border">
            <CardContent className="py-12 text-center">
              <Lightbulb className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">No suggestions found for {selectedHostel}</p>
            </CardContent>
          </Card>
        )}
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex justify-center">
          <Pagination>
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className={currentPage === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                />
              </PaginationItem>
              <PaginationItem>
                <span className="text-sm px-4">
                  Page {currentPage} of {totalPages}
                </span>
              </PaginationItem>
              <PaginationItem>
                <PaginationNext
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className={currentPage === totalPages ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </div>
      )}
    </div>
  );
}
