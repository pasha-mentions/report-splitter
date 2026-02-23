import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Users, UserX, UserMinus, UserCheck, UserPlus, Repeat, TrendingUp, ArrowLeft, BarChart3, Copy, Search, List } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";

export default function ArtistInsightsPage() {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear.toString());
  const [allArtistsSearch, setAllArtistsSearch] = useState('');
  const { toast } = useToast();

  // Query для one-song artists
  const { data: oneSongArtists, isLoading: oneSongLoading } = useQuery<Array<{
    artist: string;
    songCount: number;
    firstSeenPeriod: string;
  }>>({
    queryKey: ['/api/artist-insights/one-song-artists'],
  });

  // Query для inactive artists
  const { data: inactiveArtists, isLoading: inactiveLoading } = useQuery<Array<{
    artist: string;
    lastReleasePeriod: string;
    monthsSinceLastRelease: number;
  }>>({
    queryKey: ['/api/artist-insights/inactive-artists'],
  });

  // Query для lost artists
  const { data: lostArtists, isLoading: lostLoading } = useQuery<Array<{
    artist: string;
    lastReleasePeriod: string;
    monthsSinceLastRelease: number;
  }>>({
    queryKey: ['/api/artist-insights/lost-artists'],
  });

  // Query для regular artists
  const { data: regularArtists, isLoading: regularLoading } = useQuery<Array<{
    artist: string;
    songCount: number;
    year: string;
  }>>({
    queryKey: [`/api/artist-insights/regular-artists?year=${selectedYear}`],
  });

  // Query для single-release year
  const { data: singleReleaseArtists, isLoading: singleReleaseLoading } = useQuery<Array<{
    artist: string;
    songCount: number;
    year: string;
  }>>({
    queryKey: [`/api/artist-insights/single-release-year?year=${selectedYear}`],
  });

  // Query для returning artists
  const { data: returningArtists, isLoading: returningLoading } = useQuery<Array<{
    artist: string;
    gapMonths: number;
    returnPeriod: string;
    previousPeriod: string;
  }>>({
    queryKey: ['/api/artist-insights/returning-artists'],
  });

  // Query для retained artists
  const { data: retainedArtists, isLoading: retainedLoading } = useQuery<Array<{
    artist: string;
    consecutiveYears: number;
    yearsActive: string[];
  }>>({
    queryKey: ['/api/artist-insights/retained-artists'],
  });

  // Query для всіх артистів за весь час
  const { data: allArtistsData, isLoading: allArtistsLoading } = useQuery<{
    total: number;
    artists: string[];
  }>({
    queryKey: ['/api/artist-insights/all-artists'],
  });

  const filteredAllArtists = allArtistsData?.artists?.filter(name =>
    name.toLowerCase().includes(allArtistsSearch.toLowerCase())
  ) || [];

  // Year selector options (останні 6 років)
  const yearOptions = Array.from({ length: 6 }, (_, i) => (currentYear - i).toString());

  // Функція для копіювання імен артистів у буфер обміну
  const copyArtistsToClipboard = async (artists: Array<{ artist: string }>, category: string) => {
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
      const text = artists.map(a => a.artist).join('\n');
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
            <div className="flex gap-2">
              <Link href="/analytics">
                <Button variant="outline" size="sm" data-testid="button-analytics">
                  <BarChart3 className="h-4 w-4 mr-2" />
                  Аналітика
                </Button>
              </Link>
            </div>
          </div>
          <h1 className="text-3xl font-bold">Аналітика артистів</h1>
          <p className="text-muted-foreground mt-2">
            Lifecycle analysis та продуктивність артистів платформи
          </p>
        </header>

        {/* All Artists - повний перелік */}
        <Card data-testid="card-all-artists">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <CardTitle className="flex items-center gap-2">
                  <List className="h-5 w-5 text-muted-foreground" />
                  Усі артисти
                  {allArtistsData && (
                    <span className="text-base font-normal text-muted-foreground">
                      ({allArtistsData.total})
                    </span>
                  )}
                </CardTitle>
                <CardDescription>
                  Повний перелік усіх артистів за весь час
                </CardDescription>
              </div>
              {!allArtistsLoading && allArtistsData && allArtistsData.artists.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    const names = allArtistsSearch ? filteredAllArtists : allArtistsData.artists;
                    if (!navigator.clipboard) {
                      toast({ variant: 'destructive', title: 'Не підтримується', description: 'Ваш браузер не підтримує копіювання' });
                      return;
                    }
                    try {
                      await navigator.clipboard.writeText(names.join('\n'));
                      toast({ title: 'Скопійовано!', description: `${names.length} імен артистів скопійовано в буфер обміну` });
                    } catch {
                      toast({ variant: 'destructive', title: 'Помилка копіювання', description: 'Не вдалося скопіювати' });
                    }
                  }}
                  data-testid="button-copy-all-artists"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {allArtistsLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : !allArtistsData || allArtistsData.artists.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">Немає даних</p>
            ) : (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Пошук артиста..."
                    value={allArtistsSearch}
                    onChange={(e) => setAllArtistsSearch(e.target.value)}
                    className="pl-9"
                    data-testid="input-search-all-artists"
                  />
                </div>
                <p className="text-sm text-muted-foreground">
                  {allArtistsSearch
                    ? `Знайдено: ${filteredAllArtists.length} з ${allArtistsData.total}`
                    : `Всього: ${allArtistsData.total} артистів`
                  }
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 max-h-96 overflow-y-auto">
                  {filteredAllArtists.map((name, idx) => (
                    <div
                      key={idx}
                      className="text-sm p-2 rounded border bg-card hover-elevate truncate"
                      data-testid={`artist-all-${idx}`}
                    >
                      {name}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* One-song artists */}
        <Card data-testid="card-one-song-artists">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-primary" />
                  One-hit артисти
                </CardTitle>
                <CardDescription>
                  Артисти з однією піснею за весь період
                </CardDescription>
              </div>
              {!oneSongLoading && oneSongArtists && oneSongArtists.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => copyArtistsToClipboard(oneSongArtists, 'One-hit артисти')}
                  data-testid="button-copy-one-song-artists"
                  className="h-8"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {oneSongLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : !oneSongArtists || oneSongArtists.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">Немає даних</p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm font-medium mb-4">
                  Всього: <span className="text-primary font-bold">{oneSongArtists.length}</span> артистів
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto">
                  {oneSongArtists.map((artist, idx) => (
                    <div
                      key={idx}
                      className="text-sm p-2 rounded border bg-card hover-elevate"
                      data-testid={`artist-one-song-${idx}`}
                    >
                      <p className="font-medium truncate">{artist.artist}</p>
                      <p className="text-xs text-muted-foreground">
                        Дебют: {artist.firstSeenPeriod}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Inactive artists */}
        <Card data-testid="card-inactive-artists">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <CardTitle className="flex items-center gap-2">
                  <UserMinus className="h-5 w-5 text-orange-500" />
                  Неактивні артисти
                </CardTitle>
                <CardDescription>
                  Без нових релізів понад 12 місяців
                </CardDescription>
              </div>
              {!inactiveLoading && inactiveArtists && inactiveArtists.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => copyArtistsToClipboard(inactiveArtists, 'Неактивні артисти')}
                  data-testid="button-copy-inactive-artists"
                  className="h-8"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {inactiveLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : !inactiveArtists || inactiveArtists.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">Немає даних</p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm font-medium mb-4">
                  Всього: <span className="text-orange-500 font-bold">{inactiveArtists.length}</span> артистів
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto">
                  {inactiveArtists.map((artist, idx) => (
                    <div
                      key={idx}
                      className="text-sm p-2 rounded border bg-card hover-elevate"
                      data-testid={`artist-inactive-${idx}`}
                    >
                      <p className="font-medium truncate">{artist.artist}</p>
                      <p className="text-xs text-muted-foreground">
                        Останній реліз: {artist.lastReleasePeriod}
                      </p>
                      <p className="text-xs text-orange-500">
                        {artist.monthsSinceLastRelease} місяців тому
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Lost artists */}
        <Card data-testid="card-lost-artists">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <CardTitle className="flex items-center gap-2">
                  <UserX className="h-5 w-5 text-red-500" />
                  Втрачені артисти
                </CardTitle>
                <CardDescription>
                  Без релізів понад 18 місяців (можливо назавжди покинули)
                </CardDescription>
              </div>
              {!lostLoading && lostArtists && lostArtists.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => copyArtistsToClipboard(lostArtists, 'Втрачені артисти')}
                  data-testid="button-copy-lost-artists"
                  className="h-8"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {lostLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : !lostArtists || lostArtists.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">Немає даних</p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm font-medium mb-4">
                  Всього: <span className="text-red-500 font-bold">{lostArtists.length}</span> артистів
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto">
                  {lostArtists.map((artist, idx) => (
                    <div
                      key={idx}
                      className="text-sm p-2 rounded border bg-card hover-elevate"
                      data-testid={`artist-lost-${idx}`}
                    >
                      <p className="font-medium truncate">{artist.artist}</p>
                      <p className="text-xs text-muted-foreground">
                        Останній реліз: {artist.lastReleasePeriod}
                      </p>
                      <p className="text-xs text-red-500">
                        {artist.monthsSinceLastRelease} місяців тому
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Regular artists + Single-release year (side by side з year selector) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Regular artists */}
          <Card data-testid="card-regular-artists">
            <CardHeader>
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <CardTitle className="flex items-center gap-2">
                    <UserCheck className="h-5 w-5 text-green-500" />
                    Регулярні артисти
                  </CardTitle>
                  <CardDescription>
                    Стабільно випускають 1-3 пісні за рік
                  </CardDescription>
                </div>
                {!regularLoading && regularArtists && regularArtists.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copyArtistsToClipboard(regularArtists, 'Регулярні артисти')}
                    data-testid="button-copy-regular-artists"
                    className="h-8"
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="w-32" data-testid="select-year-regular">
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
            </CardHeader>
            <CardContent>
              {regularLoading ? (
                <Skeleton className="h-40 w-full" />
              ) : !regularArtists || regularArtists.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">Немає даних</p>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm font-medium mb-4">
                    Всього: <span className="text-green-500 font-bold">{regularArtists.length}</span> артистів
                  </p>
                  <div className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto">
                    {regularArtists.map((artist, idx) => (
                      <div
                        key={idx}
                        className="text-sm p-2 rounded border bg-card hover-elevate"
                        data-testid={`artist-regular-${idx}`}
                      >
                        <p className="font-medium truncate">{artist.artist}</p>
                        <p className="text-xs text-muted-foreground">
                          {artist.songCount} {artist.songCount === 1 ? 'пісня' : 'пісні'}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Single-release year */}
          <Card data-testid="card-single-release-year">
            <CardHeader>
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <CardTitle className="flex items-center gap-2">
                    <UserPlus className="h-5 w-5 text-blue-500" />
                    Single-release артисти
                  </CardTitle>
                  <CardDescription>
                    Лише одна пісня за обраний рік
                  </CardDescription>
                </div>
                {!singleReleaseLoading && singleReleaseArtists && singleReleaseArtists.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => copyArtistsToClipboard(singleReleaseArtists, 'Single-release артисти')}
                    data-testid="button-copy-single-release-artists"
                    className="h-8"
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="w-32" data-testid="select-year-single">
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
            </CardHeader>
            <CardContent>
              {singleReleaseLoading ? (
                <Skeleton className="h-40 w-full" />
              ) : !singleReleaseArtists || singleReleaseArtists.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">Немає даних</p>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm font-medium mb-4">
                    Всього: <span className="text-blue-500 font-bold">{singleReleaseArtists.length}</span> артистів
                  </p>
                  <div className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto">
                    {singleReleaseArtists.map((artist, idx) => (
                      <div
                        key={idx}
                        className="text-sm p-2 rounded border bg-card hover-elevate"
                        data-testid={`artist-single-${idx}`}
                      >
                        <p className="font-medium truncate">{artist.artist}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Returning artists */}
        <Card data-testid="card-returning-artists">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <CardTitle className="flex items-center gap-2">
                  <Repeat className="h-5 w-5 text-purple-500" />
                  Артисти що повернулися
                </CardTitle>
                <CardDescription>
                  Повернулися після перерви понад 6 місяців
                </CardDescription>
              </div>
              {!returningLoading && returningArtists && returningArtists.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => copyArtistsToClipboard(returningArtists, 'Артисти що повернулися')}
                  data-testid="button-copy-returning-artists"
                  className="h-8"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {returningLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : !returningArtists || returningArtists.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">Немає даних</p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm font-medium mb-4">
                  Всього: <span className="text-purple-500 font-bold">{returningArtists.length}</span> артистів
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto">
                  {returningArtists.map((artist, idx) => (
                    <div
                      key={idx}
                      className="text-sm p-2 rounded border bg-card hover-elevate"
                      data-testid={`artist-returning-${idx}`}
                    >
                      <p className="font-medium truncate">{artist.artist}</p>
                      <p className="text-xs text-muted-foreground">
                        Перерва: {artist.gapMonths} місяців
                      </p>
                      <p className="text-xs text-purple-500">
                        {artist.previousPeriod} → {artist.returnPeriod}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Retained artists */}
        <Card data-testid="card-retained-artists">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-green-600" />
                  Утримані артисти
                </CardTitle>
                <CardDescription>
                  Випускають пісні 2+ роки підряд (лояльні)
                </CardDescription>
              </div>
              {!retainedLoading && retainedArtists && retainedArtists.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => copyArtistsToClipboard(retainedArtists, 'Утримані артисти')}
                  data-testid="button-copy-retained-artists-insights"
                  className="h-8"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {retainedLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : !retainedArtists || retainedArtists.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">Немає даних</p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm font-medium mb-4">
                  Всього: <span className="text-green-600 font-bold">{retainedArtists.length}</span> артистів
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto">
                  {retainedArtists.map((artist, idx) => (
                    <div
                      key={idx}
                      className="text-sm p-2 rounded border bg-card hover-elevate"
                      data-testid={`artist-retained-${idx}`}
                    >
                      <p className="font-medium truncate">{artist.artist}</p>
                      <p className="text-xs text-muted-foreground">
                        {artist.consecutiveYears} років підряд
                      </p>
                      <p className="text-xs text-green-600">
                        Роки: {artist.yearsActive.join(', ')}
                      </p>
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
