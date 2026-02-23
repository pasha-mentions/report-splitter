import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import { ArrowLeft, TrendingUp, DollarSign, Globe, Music2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

type TopEarner = {
  name: string;
  revenue: number;
  streamCount?: number;
  trackCount?: number;
};

type TopEarnersResponse = {
  data: TopEarner[];
  meta: {
    filters: {
      year: string;
      type: string;
      limit: number;
    };
    totals: {
      totalRevenue: number;
      recordCount: number;
    };
  };
};

type RevenueGrowthPeriod = {
  period: string;
  revenue: number;
  growthPercent: number | null;
};

type RevenueGrowthResponse = {
  data: RevenueGrowthPeriod[];
  meta: {
    filters: {
      year: string;
    };
    totals: {
      totalRevenue: number;
      periodCount: number;
    };
  };
};

type ServiceDistribution = {
  service: string;
  revenue: number;
  streamCount?: number;
  percentage: number;
  topTrack: string;
};

type ServiceDistributionResponse = {
  data: ServiceDistribution[];
  meta: {
    filters: {
      year: string;
    };
    totals: {
      totalRevenue: number;
      serviceCount: number;
    };
  };
};

type GeoAnalysis = {
  country: string;
  revenue: number;
  percentage: number;
  topArtist: string;
  topTrack: string;
};

type GeoAnalysisResponse = {
  data: GeoAnalysis[];
  meta: {
    filters: {
      year: string;
      limit: number;
    };
    totals: {
      totalRevenue: number;
      countryCount: number;
    };
  };
};

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];

export default function RoyaltyMetricsPage() {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState('2024'); // Default to 2024 - має реальні дані
  const [earnerType, setEarnerType] = useState<'artist' | 'track'>('artist');
  const [sortBy, setSortBy] = useState<'revenue' | 'streams'>('revenue');

  // Query для top earners
  const { data: topEarnersData, isLoading: topEarnersLoading } = useQuery<TopEarnersResponse>({
    queryKey: ['/api/royalty-metrics/top-earners', selectedYear, earnerType, sortBy],
    queryFn: async () => {
      const response = await fetch(`/api/royalty-metrics/top-earners?year=${selectedYear}&type=${earnerType}&limit=10&sortBy=${sortBy}`);
      if (!response.ok) throw new Error('Failed to fetch top earners');
      return response.json();
    },
  });

  // Query для revenue growth
  const { data: revenueGrowthData, isLoading: revenueGrowthLoading } = useQuery<RevenueGrowthResponse>({
    queryKey: ['/api/royalty-metrics/revenue-growth', selectedYear],
    queryFn: async () => {
      const response = await fetch(`/api/royalty-metrics/revenue-growth?year=${selectedYear}`);
      if (!response.ok) throw new Error('Failed to fetch revenue growth');
      return response.json();
    },
  });

  // Query для service distribution
  const { data: serviceDistData, isLoading: serviceDistLoading } = useQuery<ServiceDistributionResponse>({
    queryKey: ['/api/royalty-metrics/service-distribution', selectedYear],
    queryFn: async () => {
      const response = await fetch(`/api/royalty-metrics/service-distribution?year=${selectedYear}`);
      if (!response.ok) throw new Error('Failed to fetch service distribution');
      return response.json();
    },
  });

  // Query для geo analysis
  const { data: geoData, isLoading: geoLoading } = useQuery<GeoAnalysisResponse>({
    queryKey: ['/api/royalty-metrics/geo-analysis', selectedYear],
    queryFn: async () => {
      const response = await fetch(`/api/royalty-metrics/geo-analysis?year=${selectedYear}&limit=10`);
      if (!response.ok) throw new Error('Failed to fetch geo analysis');
      return response.json();
    },
  });

  // Year selector options (останні 6 років)
  const yearOptions = Array.from({ length: 6 }, (_, i) => (currentYear - i).toString());

  // Форматування грошей (EUR - всі дані в євро)
  const formatMoney = (value: number) => {
    return new Intl.NumberFormat('uk-UA', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  };

  // Форматування числа
  const formatNumber = (value: number) => {
    return new Intl.NumberFormat('uk-UA').format(value);
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <header>
          <div className="flex items-center justify-between gap-4 flex-wrap mb-4">
            <Link href="/">
              <Button variant="ghost" size="sm" data-testid="button-back">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Назад
              </Button>
            </Link>
          </div>
          <h1 className="text-3xl font-bold">Метрики роялті</h1>
          <p className="text-muted-foreground mt-2">
            Аналітика доходів, розподіл по сервісах та географія виплат
          </p>
        </header>

        {/* Фільтри */}
        <Card data-testid="card-filters">
          <CardHeader>
            <CardTitle>Фільтри</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Рік</label>
                <Select value={selectedYear} onValueChange={setSelectedYear}>
                  <SelectTrigger data-testid="select-year">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {yearOptions.map((year) => (
                      <SelectItem key={year} value={year}>
                        {year}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Тип отримувача</label>
                <Select value={earnerType} onValueChange={(val) => setEarnerType(val as 'artist' | 'track')}>
                  <SelectTrigger data-testid="select-earner-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="artist">Артисти</SelectItem>
                    <SelectItem value="track">Треки</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Сортування</label>
                <Select value={sortBy} onValueChange={(val) => setSortBy(val as 'revenue' | 'streams')}>
                  <SelectTrigger data-testid="select-sort-by">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="revenue">За доходом</SelectItem>
                    <SelectItem value="streams">За прослуховуваннями</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Top Earners */}
        <Card data-testid="card-top-earners">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {sortBy === 'revenue' ? (
                <DollarSign className="h-5 w-5 text-primary" />
              ) : (
                <Music2 className="h-5 w-5 text-primary" />
              )}
              Топ {earnerType === 'artist' ? 'артистів' : 'треків'} {sortBy === 'revenue' ? 'за доходами' : 'за прослуховуваннями'}
            </CardTitle>
            <CardDescription>
              {selectedYear} рік • Всього: {topEarnersData ? formatMoney(topEarnersData.meta.totals.totalRevenue) : '—'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {topEarnersLoading ? (
              <Skeleton className="h-96 w-full" />
            ) : !topEarnersData || topEarnersData.data.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">Немає даних за {selectedYear} рік</p>
            ) : (
              <div className="space-y-4">
                <ResponsiveContainer width="100%" height={400}>
                  <BarChart data={topEarnersData.data}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis 
                      dataKey="name" 
                      stroke="hsl(var(--muted-foreground))"
                      angle={-45}
                      textAnchor="end"
                      height={120}
                    />
                    <YAxis stroke="hsl(var(--muted-foreground))" />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: 'hsl(var(--card))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: '8px'
                      }}
                      formatter={(value: number) => sortBy === 'revenue' ? formatMoney(value) : formatNumber(value)}
                    />
                    <Legend />
                    {sortBy === 'revenue' ? (
                      <Bar dataKey="revenue" name="Дохід (€)" fill="hsl(var(--primary))" />
                    ) : (
                      <Bar dataKey="streamCount" name="Прослуховування" fill="hsl(var(--primary))" />
                    )}
                  </BarChart>
                </ResponsiveContainer>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                  {topEarnersData.data.slice(0, 5).map((earner, index) => (
                    <div 
                      key={earner.name} 
                      className="flex items-center justify-between p-4 bg-card/50 rounded-lg border border-border"
                      data-testid={`earner-${index}`}
                    >
                      <div className="flex-1 min-w-0">
                        <Badge variant="outline" className="mb-1">#{index + 1}</Badge>
                        <p className="font-medium truncate">{earner.name}</p>
                        {earnerType === 'artist' && earner.trackCount && (
                          <p className="text-sm text-muted-foreground">{earner.trackCount} треків</p>
                        )}
                        {sortBy === 'revenue' ? (
                          earner.streamCount && (
                            <p className="text-sm text-muted-foreground">{formatNumber(earner.streamCount)} прослуховувань</p>
                          )
                        ) : (
                          <p className="text-sm text-muted-foreground">{formatMoney(earner.revenue)}</p>
                        )}
                      </div>
                      <p className="text-lg font-bold text-primary ml-4">
                        {sortBy === 'revenue' ? formatMoney(earner.revenue) : formatNumber(earner.streamCount || 0)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Revenue Growth */}
        <Card data-testid="card-revenue-growth">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-primary" />
              Динаміка доходів
            </CardTitle>
            <CardDescription>
              {selectedYear} рік • Всього: {revenueGrowthData ? formatMoney(revenueGrowthData.meta.totals.totalRevenue) : '—'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {revenueGrowthLoading ? (
              <Skeleton className="h-96 w-full" />
            ) : !revenueGrowthData || revenueGrowthData.data.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">Немає даних за вибраний період</p>
            ) : (
              <ResponsiveContainer width="100%" height={400}>
                <LineChart data={revenueGrowthData.data}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis 
                    dataKey="period" 
                    stroke="hsl(var(--muted-foreground))"
                  />
                  <YAxis stroke="hsl(var(--muted-foreground))" />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '8px'
                    }}
                    formatter={(value: any, name: string) => {
                      if (name === 'revenue' && typeof value === 'number') return formatMoney(value);
                      if (name === 'growthPercent') {
                        return typeof value === 'number' ? `${value.toFixed(1)}%` : 'N/A';
                      }
                      return value ?? 'N/A';
                    }}
                  />
                  <Legend />
                  <Line 
                    type="monotone" 
                    dataKey="revenue" 
                    name="Дохід (€)" 
                    stroke="hsl(var(--primary))" 
                    strokeWidth={2}
                    dot={{ fill: 'hsl(var(--primary))' }}
                  />
                  <Line 
                    type="monotone" 
                    dataKey="growthPercent" 
                    name="Ріст (%)" 
                    stroke="#10b981" 
                    strokeWidth={2}
                    dot={{ fill: '#10b981' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Service Distribution */}
        <Card data-testid="card-service-distribution">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Music2 className="h-5 w-5 text-primary" />
              Розподіл по сервісах
            </CardTitle>
            <CardDescription>
              {selectedYear} рік • Всього сервісів: {serviceDistData?.meta.totals.serviceCount || 0}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {serviceDistLoading ? (
              <Skeleton className="h-96 w-full" />
            ) : !serviceDistData || serviceDistData.data.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">Немає даних за {selectedYear} рік</p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <ResponsiveContainer width="100%" height={400}>
                  <PieChart>
                    <Pie
                      data={serviceDistData.data}
                      dataKey="revenue"
                      nameKey="service"
                      cx="50%"
                      cy="50%"
                      outerRadius={120}
                      label={(entry) => `${entry.service} (${entry.percentage.toFixed(1)}%)`}
                    >
                      {serviceDistData.data.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: 'hsl(var(--card))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: '8px'
                      }}
                      formatter={(value: number) => formatMoney(value)}
                    />
                  </PieChart>
                </ResponsiveContainer>

                <div className="space-y-3">
                  {serviceDistData.data.map((service, index) => (
                    <div 
                      key={service.service} 
                      className="p-4 bg-card/50 rounded-lg border border-border"
                      data-testid={`service-${index}`}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <div 
                          className="w-3 h-3 rounded-full" 
                          style={{ backgroundColor: COLORS[index % COLORS.length] }}
                        />
                        <p className="font-medium">{service.service}</p>
                        <Badge variant="outline" className="ml-auto">{service.percentage.toFixed(1)}%</Badge>
                      </div>
                      <p className="text-sm text-muted-foreground mb-1">{formatMoney(service.revenue)}</p>
                      {service.topTrack && service.topTrack !== '—' && (
                        <div className="text-sm mt-2 pt-2 border-t border-border">
                          <p className="text-muted-foreground">Топ трек:</p>
                          <p className="font-medium">{service.topTrack}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Geographic Analysis */}
        <Card data-testid="card-geo-analysis">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Globe className="h-5 w-5 text-primary" />
              Географічний розподіл
            </CardTitle>
            <CardDescription>
              {selectedYear} рік • Всього країн: {geoData?.meta.totals.countryCount || 0}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {geoLoading ? (
              <Skeleton className="h-96 w-full" />
            ) : !geoData || geoData.data.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">Немає даних за {selectedYear} рік</p>
            ) : (
              <div className="space-y-4">
                <ResponsiveContainer width="100%" height={400}>
                  <BarChart data={geoData.data} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis type="number" stroke="hsl(var(--muted-foreground))" />
                    <YAxis 
                      dataKey="country" 
                      type="category" 
                      stroke="hsl(var(--muted-foreground))"
                      width={100}
                    />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: 'hsl(var(--card))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: '8px'
                      }}
                      formatter={(value: number) => formatMoney(value)}
                    />
                    <Legend />
                    <Bar dataKey="revenue" name="Дохід (€)" fill="hsl(var(--primary))" />
                  </BarChart>
                </ResponsiveContainer>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                  {geoData.data.map((country, index) => (
                    <div 
                      key={country.country} 
                      className="p-4 bg-card/50 rounded-lg border border-border"
                      data-testid={`country-${index}`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div>
                          <Badge variant="outline" className="mb-1">#{index + 1}</Badge>
                          <p className="font-medium">{country.country}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-bold text-primary">{formatMoney(country.revenue)}</p>
                          <p className="text-sm text-muted-foreground">{country.percentage.toFixed(1)}%</p>
                        </div>
                      </div>
                      <div className="space-y-2 mt-3 pt-3 border-t border-border">
                        {country.topArtist && country.topArtist !== '—' && (
                          <div className="text-sm">
                            <p className="text-muted-foreground">Топ артист:</p>
                            <p className="font-medium">{country.topArtist}</p>
                          </div>
                        )}
                        {country.topTrack && country.topTrack !== '—' && (
                          <div className="text-sm">
                            <p className="text-muted-foreground">Топ трек:</p>
                            <p className="font-medium">{country.topTrack}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
