import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import { ArrowLeft, TrendingUp, Users, UserPlus, UserMinus, Calendar, Music, Database, Loader2, Copy, Play, DollarSign, Clock } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';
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
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

type TrendData = {
  period: string;
  artistCount: number;
};

type SongTrendData = {
  period: string;
  songCount: number;
};

type ChurnData = {
  currentPeriod: string;
  previousPeriod: string | null;
  newArtists: string[];
  lostArtists: string[];
  retainedArtists: string[];
  totalCurrent: number;
  totalPrevious: number;
};

type OverviewData = {
  totalArtists: number;
  totalSongs: number;
  totalStreams: number;
  totalRoyalties: number;
};

type LtvData = {
  averageLtv: number;
  artistCount: number;
};

// Генерація списку періодів від 01-2023 до поточного місяця
const generatePeriodOptions = () => {
  const periods: string[] = [];
  const now = new Date();
  const startYear = 2023;
  const startMonth = 1;
  
  for (let year = startYear; year <= now.getFullYear(); year++) {
    const monthStart = year === startYear ? startMonth : 1;
    const monthEnd = year === now.getFullYear() ? now.getMonth() + 1 : 12;
    
    for (let month = monthStart; month <= monthEnd; month++) {
      const monthStr = month.toString().padStart(2, '0');
      periods.push(`${monthStr}-${year}`);
    }
  }
  return periods;
};

const PERIOD_OPTIONS = generatePeriodOptions();

const formatPeriodLabel = (period: string) => {
  const [month, year] = period.split('-');
  const monthNames = [
    'Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень',
    'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'
  ];
  return `${monthNames[parseInt(month) - 1]} ${year}`;
};

export default function AnalyticsPage() {
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [overviewStartPeriod, setOverviewStartPeriod] = useState<string>('');
  const [overviewEndPeriod, setOverviewEndPeriod] = useState<string>('');
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationProgress, setMigrationProgress] = useState(0);
  const [migrationMessage, setMigrationMessage] = useState('');
  const { toast } = useToast();

  const { data: trends, isLoading: trendsLoading } = useQuery<TrendData[]>({
    queryKey: ['/api/analytics/artist-trends'],
  });

  const { data: songTrends, isLoading: songTrendsLoading } = useQuery<SongTrendData[]>({
    queryKey: ['/api/analytics/song-trends'],
  });

  const { data: churnData, isLoading: churnLoading } = useQuery<ChurnData>({
    queryKey: ['/api/analytics/artist-churn', selectedPeriod],
    enabled: !!selectedPeriod,
  });

  const { data: overview, isLoading: overviewLoading } = useQuery<OverviewData>({
    queryKey: ['/api/analytics/overview', overviewStartPeriod, overviewEndPeriod],
    queryFn: async () => {
      // Build URL inside queryFn to avoid stale closure
      const url = overviewStartPeriod && overviewEndPeriod 
        ? `/api/analytics/overview?startPeriod=${overviewStartPeriod}&endPeriod=${overviewEndPeriod}` 
        : '/api/analytics/overview';
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch overview');
      return res.json();
    },
  });

  const { data: ltvData, isLoading: ltvLoading } = useQuery<LtvData>({
    queryKey: ['/api/analytics/artist-ltv', overviewStartPeriod, overviewEndPeriod],
    queryFn: async () => {
      const url = overviewStartPeriod && overviewEndPeriod 
        ? `/api/analytics/artist-ltv?startPeriod=${overviewStartPeriod}&endPeriod=${overviewEndPeriod}` 
        : '/api/analytics/artist-ltv';
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch LTV');
      return res.json();
    },
  });

  // Автоматично вибираємо останній період, коли дані завантажені
  useEffect(() => {
    if (trends && trends.length > 0 && !selectedPeriod) {
      setSelectedPeriod(trends[trends.length - 1].period);
    }
  }, [trends, selectedPeriod]);

  // Функція для копіювання імен артистів у буфер обміну
  const copyArtistsToClipboard = async (artists: string[], category: string) => {
    if (!artists || artists.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Порожній список',
        description: 'Немає артистів для копіювання',
      });
      return;
    }

    // Перевірка на підтримку Clipboard API
    if (!navigator.clipboard) {
      toast({
        variant: 'destructive',
        title: 'Не підтримується',
        description: 'Ваш браузер не підтримує копіювання в буфер обміну',
      });
      return;
    }

    try {
      const text = artists.join('\n');
      await navigator.clipboard.writeText(text);
      toast({
        title: 'Скопійовано!',
        description: `${artists.length} імен артистів (${category}) скопійовано в буфер обміну`,
      });
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Помилка копіювання',
        description: 'Не вдалося скопіювати список артистів',
      });
    }
  };

  // Функція для запуску міграції пісень
  const startMigration = async () => {
    setIsMigrating(true);
    setMigrationProgress(0);
    setMigrationMessage('Початок міграції...');

    try {
      const response = await fetch('/api/migrate-songs', {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error("Помилка з'єднання з сервером");
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('Не вдалося отримати відповідь від сервера');
      }

      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = JSON.parse(line.slice(6));

            if (data.type === 'start') {
              setMigrationMessage(data.message);
            } else if (data.type === 'progress') {
              setMigrationProgress(data.progress);
              setMigrationMessage(data.message);
            } else if (data.type === 'report-success') {
              setMigrationMessage(data.message);
            } else if (data.type === 'report-error') {
              console.error('Report error:', data.error);
            } else if (data.type === 'complete') {
              setMigrationProgress(100);
              setMigrationMessage(data.message);
              
              toast({
                title: 'Міграція завершена',
                description: `Успішно оброблено ${data.successCount}/${data.totalReports} звітів. Додано ${data.totalSongsAdded} нових пісень.`,
              });

              // Оновлюємо дані графіка
              queryClient.invalidateQueries({ queryKey: ['/api/analytics/song-trends'] });
              
              setTimeout(() => {
                setIsMigrating(false);
              }, 2000);
            } else if (data.type === 'error') {
              throw new Error(data.message);
            }
          }
        }
      }
    } catch (error) {
      console.error('Migration error:', error);
      toast({
        variant: 'destructive',
        title: 'Помилка міграції',
        description: error instanceof Error ? error.message : 'Невідома помилка',
      });
      setIsMigrating(false);
    }
  };

  // Підготовка даних для графіка приросту/відтоку
  const churnChartData = churnData
    ? [
        {
          name: 'Приріст',
          value: churnData.newArtists.length,
          fill: '#10b981',
        },
        {
          name: 'Відтік',
          value: churnData.lostArtists.length,
          fill: '#ef4444',
        },
        {
          name: 'Утримано',
          value: churnData.retainedArtists.length,
          fill: '#3b82f6',
        },
      ]
    : [];

  if (trendsLoading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="container max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-12">
          <header className="mb-8">
            <Link href="/">
              <Button variant="ghost" size="sm" className="mb-4" data-testid="button-back">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Назад
              </Button>
            </Link>
            <h1 className="text-3xl md:text-4xl font-bold" data-testid="text-page-title">
              Аналітика платформи
            </h1>
            <p className="text-muted-foreground mt-2">
              Динаміка артистів та тренди дистрибуції
            </p>
          </header>

          <div className="space-y-6">
            <Card>
              <CardContent className="p-6">
                <Skeleton className="h-80 w-full" />
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  if (!trends || trends.length === 0) {
    return (
      <div className="min-h-screen bg-background">
        <div className="container max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-12">
          <header className="mb-8">
            <Link href="/">
              <Button variant="ghost" size="sm" className="mb-4" data-testid="button-back">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Назад
              </Button>
            </Link>
            <h1 className="text-3xl md:text-4xl font-bold" data-testid="text-page-title">
              Аналітика платформи
            </h1>
            <p className="text-muted-foreground mt-2">
              Динаміка артистів та тренди дистрибуції
            </p>
          </header>

          <Card>
            <CardContent className="p-12 text-center">
              <TrendingUp className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-2">Недостатньо даних</h3>
              <p className="text-muted-foreground mb-6">
                Завантажте кілька звітів, щоб побачити аналітику
              </p>
              <Link href="/">
                <Button data-testid="button-upload-first">
                  Завантажити звіт
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-12">
        <header className="mb-8">
          <Link href="/">
            <Button variant="ghost" size="sm" className="mb-4" data-testid="button-back">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Назад
            </Button>
          </Link>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-3xl md:text-4xl font-bold" data-testid="text-page-title">
                Аналітика платформи
              </h1>
              <p className="text-muted-foreground mt-2">
                Динаміка артистів та тренди дистрибуції
              </p>
            </div>
            <div className="flex gap-2">
              <Link href="/history">
                <Button variant="outline" data-testid="button-history">
                  Історія звітів
                </Button>
              </Link>
            </div>
          </div>
        </header>

        <div className="space-y-6">
          {/* Загальна статистика платформи */}
          <Card data-testid="card-overview-section">
            <CardHeader className="pb-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <CardTitle className="text-lg">Загальна статистика</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={overviewStartPeriod} onValueChange={setOverviewStartPeriod}>
                    <SelectTrigger className="w-[160px]" data-testid="select-overview-start">
                      <SelectValue placeholder="Початок" />
                    </SelectTrigger>
                    <SelectContent>
                      {PERIOD_OPTIONS.map((period) => (
                        <SelectItem key={period} value={period}>
                          {formatPeriodLabel(period)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="text-muted-foreground">—</span>
                  <Select value={overviewEndPeriod} onValueChange={setOverviewEndPeriod}>
                    <SelectTrigger className="w-[160px]" data-testid="select-overview-end">
                      <SelectValue placeholder="Кінець" />
                    </SelectTrigger>
                    <SelectContent>
                      {PERIOD_OPTIONS.map((period) => (
                        <SelectItem key={period} value={period}>
                          {formatPeriodLabel(period)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {(overviewStartPeriod || overviewEndPeriod) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setOverviewStartPeriod('');
                        setOverviewEndPeriod('');
                      }}
                      data-testid="button-clear-period-filter"
                    >
                      Скинути
                    </Button>
                  )}
                </div>
              </div>
              {overviewStartPeriod && overviewEndPeriod && (
                <p className="text-sm text-muted-foreground mt-2">
                  Дані за період: {formatPeriodLabel(overviewStartPeriod)} — {formatPeriodLabel(overviewEndPeriod)}
                </p>
              )}
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <Card data-testid="card-total-artists">
              <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Всього артистів
                </CardTitle>
                <Users className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {overviewLoading ? (
                  <Skeleton className="h-8 w-24" />
                ) : (
                  <>
                    <div className="text-2xl font-bold" data-testid="text-total-artists">
                      {overview?.totalArtists?.toLocaleString('uk-UA') || 0}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      на платформі
                    </p>
                  </>
                )}
              </CardContent>
            </Card>

            <Card data-testid="card-total-songs">
              <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Всього пісень
                </CardTitle>
                <Music className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {overviewLoading ? (
                  <Skeleton className="h-8 w-24" />
                ) : (
                  <>
                    <div className="text-2xl font-bold" data-testid="text-total-songs">
                      {overview?.totalSongs?.toLocaleString('uk-UA') || 0}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      на платформі
                    </p>
                  </>
                )}
              </CardContent>
            </Card>

            <Card data-testid="card-total-streams">
              <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Прослуховування
                </CardTitle>
                <Play className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {overviewLoading ? (
                  <Skeleton className="h-8 w-24" />
                ) : (
                  <>
                    <div className="text-2xl font-bold" data-testid="text-total-streams">
                      {overview?.totalStreams?.toLocaleString('uk-UA') || 0}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      загалом
                    </p>
                  </>
                )}
              </CardContent>
            </Card>

            <Card data-testid="card-total-royalties">
              <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Роялті
                </CardTitle>
                <DollarSign className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {overviewLoading ? (
                  <Skeleton className="h-8 w-24" />
                ) : (
                  <>
                    <div className="text-2xl font-bold" data-testid="text-total-royalties">
                      €{overview?.totalRoyalties?.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) || '0,00'}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      загалом
                    </p>
                  </>
                )}
              </CardContent>
            </Card>

            <Card data-testid="card-artist-ltv">
              <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  LTV артиста
                </CardTitle>
                <Clock className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {ltvLoading ? (
                  <Skeleton className="h-8 w-24" />
                ) : (
                  <>
                    <div className="text-2xl font-bold" data-testid="text-artist-ltv">
                      {ltvData?.averageLtv?.toLocaleString('uk-UA', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) || '0'} міс.
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      від першої до останньої пісні
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
              </div>
            </CardContent>
          </Card>

          {/* Графік загальної кількості артистів */}
          <Card data-testid="card-artist-trends">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary" />
                Динаміка загальної кількості артистів
              </CardTitle>
              <CardDescription>
                Зміна кількості унікальних артистів по місяцях
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={350}>
                <LineChart data={trends} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis
                    dataKey="period"
                    className="text-sm"
                    stroke="hsl(var(--muted-foreground))"
                  />
                  <YAxis
                    className="text-sm"
                    stroke="hsl(var(--muted-foreground))"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '8px',
                    }}
                    labelStyle={{ color: 'hsl(var(--foreground))' }}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="artistCount"
                    name="Кількість артистів"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    dot={{ fill: 'hsl(var(--primary))', r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>

              {/* Статистика */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
                <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                  <Users className="h-8 w-8 text-primary" />
                  <div>
                    <div className="text-2xl font-bold">
                      {trends[trends.length - 1]?.artistCount || 0}
                    </div>
                    <div className="text-sm text-muted-foreground">Артистів зараз</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                  <Calendar className="h-8 w-8 text-blue-500" />
                  <div>
                    <div className="text-2xl font-bold">{trends.length}</div>
                    <div className="text-sm text-muted-foreground">Періодів</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                  <TrendingUp className="h-8 w-8 text-green-500" />
                  <div>
                    <div className="text-2xl font-bold">
                      {trends.length > 1
                        ? ((trends[trends.length - 1].artistCount - trends[0].artistCount) /
                            trends[0].artistCount *
                            100).toFixed(1)
                        : 0}%
                    </div>
                    <div className="text-sm text-muted-foreground">Зростання</div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Migration Callout - показується тільки коли немає даних про пісні */}
          {(!songTrendsLoading && (!songTrends || songTrends.length === 0) && trends && trends.length > 0) && (
            <Card className="border-blue-500/50 bg-blue-500/5" data-testid="card-migration-callout">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database className="h-5 w-5 text-blue-500" />
                  Міграція історичних даних
                </CardTitle>
                <CardDescription>
                  Виявлено {trends.length} оброблених звітів без даних про пісні
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground mb-4">
                  Запустіть одноразову міграцію для аналізу всіх історичних звітів та витягнення інформації про пісні. 
                  Це дозволить побачити статистику нових релізів по періодах.
                </p>
                
                {!isMigrating ? (
                  <Button 
                    onClick={startMigration}
                    className="w-full sm:w-auto"
                    data-testid="button-start-migration"
                  >
                    <Database className="h-4 w-4 mr-2" />
                    Запустити міграцію
                  </Button>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <Loader2 className="h-5 w-5 animate-spin text-blue-500" />
                      <div className="flex-1">
                        <p className="text-sm font-medium">{migrationMessage}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          Прогрес: {migrationProgress}%
                        </p>
                      </div>
                    </div>
                    <div className="w-full bg-muted rounded-full h-2">
                      <div 
                        className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                        style={{ width: `${migrationProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Графік нових пісень */}
          <Card data-testid="card-song-trends">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Music className="h-5 w-5 text-primary" />
                Динаміка випуску нових пісень
              </CardTitle>
              <CardDescription>
                Кількість нових пісень, випущених по місяцях
              </CardDescription>
            </CardHeader>
            <CardContent>
              {songTrendsLoading ? (
                <Skeleton className="h-80 w-full" />
              ) : !songTrends || songTrends.length === 0 ? (
                <div className="h-80 flex items-center justify-center text-muted-foreground">
                  <div className="text-center">
                    <Music className="h-12 w-12 mx-auto mb-3 opacity-50" />
                    <p>Ще немає даних про пісні</p>
                    <p className="text-sm mt-1">Дані з'являться після завантаження звітів</p>
                  </div>
                </div>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height={350}>
                    <LineChart data={songTrends} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis
                        dataKey="period"
                        className="text-sm"
                        stroke="hsl(var(--muted-foreground))"
                      />
                      <YAxis
                        className="text-sm"
                        stroke="hsl(var(--muted-foreground))"
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'hsl(var(--card))',
                          border: '1px solid hsl(var(--border))',
                          borderRadius: '8px',
                        }}
                        labelStyle={{ color: 'hsl(var(--foreground))' }}
                      />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="songCount"
                        name="Нових пісень"
                        stroke="#10b981"
                        strokeWidth={2}
                        dot={{ fill: '#10b981', r: 4 }}
                        activeDot={{ r: 6 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>

                  {/* Статистика */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
                    <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                      <Music className="h-8 w-8 text-green-500" />
                      <div>
                        <div className="text-2xl font-bold">
                          {songTrends.reduce((sum, item) => sum + item.songCount, 0)}
                        </div>
                        <div className="text-sm text-muted-foreground">Всього пісень</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                      <TrendingUp className="h-8 w-8 text-blue-500" />
                      <div>
                        <div className="text-2xl font-bold">
                          {songTrends[songTrends.length - 1]?.songCount || 0}
                        </div>
                        <div className="text-sm text-muted-foreground">В останньому періоді</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                      <Calendar className="h-8 w-8 text-orange-500" />
                      <div>
                        <div className="text-2xl font-bold">
                          {(songTrends.reduce((sum, item) => sum + item.songCount, 0) / songTrends.length).toFixed(1)}
                        </div>
                        <div className="text-sm text-muted-foreground">Середньо за період</div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Аналіз приросту/відтоку */}
          <Card data-testid="card-artist-churn">
            <CardHeader>
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="h-5 w-5 text-primary" />
                    Аналіз приросту та відтоку артистів
                  </CardTitle>
                  <CardDescription>
                    Порівняння артистів між періодами
                  </CardDescription>
                </div>
                <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
                  <SelectTrigger className="w-[200px]" data-testid="select-period">
                    <SelectValue placeholder="Оберіть період" />
                  </SelectTrigger>
                  <SelectContent>
                    {trends.map((trend) => (
                      <SelectItem
                        key={trend.period}
                        value={trend.period}
                        data-testid={`option-period-${trend.period}`}
                      >
                        {trend.period}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              {churnLoading ? (
                <Skeleton className="h-80 w-full" />
              ) : churnData ? (
                <div className="space-y-6">
                  {/* Графік */}
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={churnChartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis
                        dataKey="name"
                        className="text-sm"
                        stroke="hsl(var(--muted-foreground))"
                      />
                      <YAxis
                        className="text-sm"
                        stroke="hsl(var(--muted-foreground))"
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'hsl(var(--card))',
                          border: '1px solid hsl(var(--border))',
                          borderRadius: '8px',
                        }}
                        labelStyle={{ color: 'hsl(var(--foreground))' }}
                      />
                      <Bar dataKey="value" name="Кількість" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>

                  {/* Інфокартки */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 rounded-lg border bg-card">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <UserPlus className="h-5 w-5 text-green-500" />
                          <h3 className="font-semibold">Нові артисти</h3>
                        </div>
                        {churnData.newArtists.length > 0 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => copyArtistsToClipboard(churnData.newArtists, 'Нові артисти')}
                            data-testid="button-copy-new-artists"
                            className="h-8"
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                      <div className="text-3xl font-bold text-green-500 mb-2">
                        {churnData.newArtists.length}
                      </div>
                      <p className="text-sm text-muted-foreground mb-3">
                        {churnData.previousPeriod
                          ? `Порівняно з ${churnData.previousPeriod}`
                          : 'Перший період'}
                      </p>
                      {churnData.newArtists.length > 0 && (
                        <details className="mt-3">
                          <summary className="cursor-pointer text-sm font-medium hover:underline">
                            Переглянути список ({churnData.newArtists.length})
                          </summary>
                          <div className="mt-2 space-y-1 max-h-48 overflow-y-auto">
                            {churnData.newArtists.map((artist, idx) => (
                              <Badge
                                key={idx}
                                variant="outline"
                                className="mr-1 mb-1"
                                data-testid={`badge-new-artist-${idx}`}
                              >
                                {artist}
                              </Badge>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>

                    <div className="p-4 rounded-lg border bg-card">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <UserMinus className="h-5 w-5 text-red-500" />
                          <h3 className="font-semibold">Відтік артистів</h3>
                        </div>
                        {churnData.lostArtists.length > 0 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => copyArtistsToClipboard(churnData.lostArtists, 'Відтік артистів')}
                            data-testid="button-copy-lost-artists"
                            className="h-8"
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                      <div className="text-3xl font-bold text-red-500 mb-2">
                        {churnData.lostArtists.length}
                      </div>
                      <p className="text-sm text-muted-foreground mb-3">
                        {churnData.previousPeriod
                          ? `Були в ${churnData.previousPeriod}`
                          : 'Немає попереднього періоду'}
                      </p>
                      {churnData.lostArtists.length > 0 && (
                        <details className="mt-3">
                          <summary className="cursor-pointer text-sm font-medium hover:underline">
                            Переглянути список ({churnData.lostArtists.length})
                          </summary>
                          <div className="mt-2 space-y-1 max-h-48 overflow-y-auto">
                            {churnData.lostArtists.map((artist, idx) => (
                              <Badge
                                key={idx}
                                variant="outline"
                                className="mr-1 mb-1"
                                data-testid={`badge-lost-artist-${idx}`}
                              >
                                {artist}
                              </Badge>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>

                    <div className="p-4 rounded-lg border bg-card">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <Users className="h-5 w-5 text-blue-500" />
                          <h3 className="font-semibold">Утримано</h3>
                        </div>
                        {churnData.retainedArtists.length > 0 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => copyArtistsToClipboard(churnData.retainedArtists, 'Утримано')}
                            data-testid="button-copy-retained-artists"
                            className="h-8"
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                      <div className="text-3xl font-bold text-blue-500 mb-2">
                        {churnData.retainedArtists.length}
                      </div>
                      <p className="text-sm text-muted-foreground mb-3">
                        {churnData.previousPeriod && churnData.totalPrevious > 0
                          ? `${((churnData.retainedArtists.length / churnData.totalPrevious) * 100).toFixed(1)}% утримання`
                          : 'Немає попереднього періоду'}
                      </p>
                      {churnData.retainedArtists.length > 0 && (
                        <details className="mt-3">
                          <summary className="cursor-pointer text-sm font-medium hover:underline">
                            Переглянути список ({churnData.retainedArtists.length})
                          </summary>
                          <div className="mt-2 space-y-1 max-h-48 overflow-y-auto">
                            {churnData.retainedArtists.map((artist, idx) => (
                              <Badge
                                key={idx}
                                variant="outline"
                                className="mr-1 mb-1"
                                data-testid={`badge-retained-artist-${idx}`}
                              >
                                {artist}
                              </Badge>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-center text-muted-foreground py-8">
                  Оберіть період для перегляду аналітики
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
