import { useQuery } from '@tanstack/react-query';
import { Link, useRoute } from 'wouter';
import { format } from 'date-fns';
import { uk } from 'date-fns/locale';
import { ArrowLeft, Calendar, FileText, Users, CheckCircle2, AlertCircle, TrendingUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Report } from '@shared/schema';

export default function HistoryPage() {
  const { data: reports, isLoading } = useQuery<Report[]>({
    queryKey: ['/api/reports'],
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="container max-w-6xl mx-auto px-4 md:px-8 py-8 md:py-12">
          <header className="mb-8">
            <Link href="/">
              <Button variant="ghost" size="sm" className="mb-4" data-testid="button-back">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Назад
              </Button>
            </Link>
            <h1 className="text-3xl md:text-4xl font-bold" data-testid="text-page-title">
              Історія звітів
            </h1>
            <p className="text-muted-foreground mt-2">
              Всі завантажені та оброблені звіти
            </p>
          </header>

          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <Card key={i}>
                <CardContent className="p-6">
                  <div className="space-y-2">
                    <Skeleton className="h-6 w-48" />
                    <Skeleton className="h-4 w-full max-w-md" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container max-w-6xl mx-auto px-4 md:px-8 py-8 md:py-12">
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
                Історія звітів
              </h1>
              <p className="text-muted-foreground mt-2">
                Всі завантажені та оброблені звіти
              </p>
            </div>
            <Link href="/analytics">
              <Button variant="outline" data-testid="button-analytics">
                <TrendingUp className="h-4 w-4 mr-2" />
                Аналітика
              </Button>
            </Link>
          </div>
        </header>

        {!reports || reports.length === 0 ? (
          <Card>
            <CardContent className="p-12 text-center">
              <FileText className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-2">Поки що немає звітів</h3>
              <p className="text-muted-foreground mb-6">
                Завантажте перший звіт, щоб побачити його тут
              </p>
              <Link href="/">
                <Button data-testid="button-upload-first">
                  Завантажити звіт
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {reports.map((report) => (
              <Link key={report.id} href={`/history/${report.id}`}>
                <Card className="hover-elevate cursor-pointer transition-all" data-testid={`card-report-${report.id}`}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div className="flex-1 min-w-0">
                        <CardTitle className="text-xl mb-2 flex items-center gap-2">
                          <FileText className="h-5 w-5 text-primary flex-shrink-0" />
                          <span className="truncate" data-testid={`text-filename-${report.id}`}>
                            {report.fileName}
                          </span>
                        </CardTitle>
                        <CardDescription className="flex items-center gap-4 flex-wrap">
                          <span className="flex items-center gap-1">
                            <Calendar className="h-4 w-4" />
                            {format(new Date(report.uploadDate), 'dd MMMM yyyy, HH:mm', { locale: uk })}
                          </span>
                          {report.reportPeriod && (
                            <span className="flex items-center gap-1">
                              <Badge variant="outline" data-testid={`badge-period-${report.id}`}>
                                {report.reportPeriod}
                              </Badge>
                            </span>
                          )}
                        </CardDescription>
                      </div>
                      <Badge 
                        variant={
                          report.status === 'success' ? 'default' : 
                          report.status === 'failed' ? 'destructive' :
                          report.status === 'partial' ? 'outline' :
                          'secondary'
                        }
                        className={`flex-shrink-0 ${report.status === 'partial' ? 'border-yellow-500 bg-yellow-500/10 text-yellow-700 dark:text-yellow-400' : ''}`}
                        data-testid={`badge-status-${report.id}`}
                      >
                        {report.status === 'success' ? (
                          <>
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                            Успішно
                          </>
                        ) : report.status === 'failed' ? (
                          <>
                            <AlertCircle className="h-3 w-3 mr-1" />
                            Помилка
                          </>
                        ) : report.status === 'processing' ? (
                          <>
                            <AlertCircle className="h-3 w-3 mr-1 animate-pulse" />
                            Обробка...
                          </>
                        ) : (
                          <>
                            <AlertCircle className="h-3 w-3 mr-1" />
                            Частково
                          </>
                        )}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-6 text-sm">
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-muted-foreground" />
                        <span data-testid={`text-artists-${report.id}`}>
                          {report.processedArtists} / {report.totalArtists} артистів оброблено
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
