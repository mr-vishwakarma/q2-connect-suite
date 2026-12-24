import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { WidgetErrorBoundary } from '@/components/common/WidgetErrorBoundary';
import FeatureUsageDashboard from '@/components/analytics/FeatureUsageDashboard';
import {
  Users,
  Activity,
  Database,
  RefreshCw,
  Home,
  AlertCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function AdminAnalytics() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-analytics'],
    queryFn: async () => {
      const response = await api.get('/analytics');
      return response.data?.data;
    },
    refetchInterval: (query) => {
      if (query.state.error) return false;
      if (typeof document !== 'undefined' && document.hidden) return false;
      return 30000;
    },
    refetchIntervalInBackground: false,
  });

  const database = data?.database ?? {};
  const sessions = data?.sessions ?? {};

  const dbData = [
    { name: 'Students', value: Number(database.totalStudents ?? 0) },
    { name: 'Rooms', value: Number(database.totalRooms ?? 0) },
    { name: 'Complaints', value: Number(database.totalComplaints ?? 0) },
    { name: 'Mess Requests', value: Number(database.totalMessRequests ?? 0) },
  ];

  const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8'];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Analytics Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Feature adoption insights and organization activity overview
          </p>
        </div>
        <Button onClick={() => void refetch()} variant="outline" size="sm" className="flex items-center gap-2">
          <RefreshCw className="w-4 h-4" />
          Refresh
        </Button>
      </div>

      <Tabs defaultValue="feature-usage" className="space-y-6">
        <TabsList>
          <TabsTrigger value="feature-usage">Feature Usage</TabsTrigger>
          <TabsTrigger value="overview">Organization Overview</TabsTrigger>
        </TabsList>

        <TabsContent value="feature-usage" className="space-y-6">
          <FeatureUsageDashboard mode="tenant" />
        </TabsContent>

        <TabsContent value="overview" className="space-y-6">
          {isLoading ? (
            <div className="flex h-[40vh] items-center justify-center">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" />
            </div>
          ) : isError || !data ? (
            <div className="bg-card border border-border rounded-2xl p-8 text-center max-w-md mx-auto space-y-3">
              <p className="text-sm font-medium text-destructive">Failed to load analytics data</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void refetch()} className="gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </Button>
            </div>
          ) : (
            <>
              {/* Tenant-Safe KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="bg-card border-border">
                  <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                    <CardTitle className="text-sm font-medium">Active Sessions</CardTitle>
                    <Activity className="w-4 h-4 text-emerald-500" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground tabular-nums">{sessions.active ?? 0}</div>
                    <p className="text-xs text-muted-foreground">Currently authenticated users</p>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border">
                  <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                    <CardTitle className="text-sm font-medium">Total Users</CardTitle>
                    <Users className="w-4 h-4 text-blue-500" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground tabular-nums">{database.totalUsers ?? 0}</div>
                    <p className="text-xs text-muted-foreground">Registered accounts</p>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border">
                  <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                    <CardTitle className="text-sm font-medium">Total Rooms</CardTitle>
                    <Home className="w-4 h-4 text-purple-500" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground tabular-nums">{database.totalRooms ?? 0}</div>
                    <p className="text-xs text-muted-foreground">Configured hostel rooms</p>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border">
                  <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                    <CardTitle className="text-sm font-medium">Total Complaints</CardTitle>
                    <AlertCircle className="w-4 h-4 text-amber-500" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground tabular-nums">{database.totalComplaints ?? 0}</div>
                    <p className="text-xs text-muted-foreground">Tracked in your organization</p>
                  </CardContent>
                </Card>
              </div>

              <WidgetErrorBoundary title="Database Overview">
                <Card className="bg-card border-border">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Database className="w-5 h-5 text-primary" />
                      Organization Records Overview
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="h-[260px] min-w-0">
                    <ResponsiveContainer width="100%" height={220} minWidth={0}>
                      <PieChart>
                        <Pie
                          data={dbData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={80}
                          fill="#8884d8"
                          paddingAngle={5}
                          dataKey="value"
                          label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`}
                        >
                          {dbData.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'hsl(var(--card))',
                            borderColor: 'hsl(var(--border))',
                            color: 'hsl(var(--foreground))',
                          }}
                          itemStyle={{ color: 'hsl(var(--foreground))' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </WidgetErrorBoundary>
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
