import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Link, useParams, useLocation } from 'wouter';
import { format } from 'date-fns';
import { uk } from 'date-fns/locale';
import { ArrowLeft, Calendar, FileText, Users, ExternalLink, CheckCircle2, XCircle, Trash2, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { queryClient, apiRequest } from '@/lib/queryClient';
import type { Report, ArtistReport } from '@shared/schema';

interface ReportDetail extends Report {
  artists: ArtistReport[];
}

export default function ReportDetailPage() {
  const params = useParams<{ id: string }>();
  const reportId = params.id;
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showClearFilesDialog, setShowClearFilesDialog] = useState(false);

  const { data: report, isLoading} = useQuery<ReportDetail>({
    queryKey: ['/api/reports', reportId],
    queryFn: async () => {
      const response = await fetch(`/api/reports/${reportId}`);
      if (!response.ok) {
        throw new Error('Помилка завантаження звіту');
      }
      return response.json();
    },
    enabled: !!reportId,
  });

  // Mutation для видалення звіту
  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiRequest('DELETE', `/api/reports/${reportId}`);
    },
    onSuccess: () => {
      setShowDeleteDialog(false);
      queryClient.invalidateQueries({ queryKey: ['/api/reports'] });
      toast({
        title: 'Звіт видалено',
        description: 'Звіт та всі файли успішно видалено з Google Drive',
      });
      setLocation('/history');
    },
    onError: (error: Error) => {
      setShowDeleteDialog(false);
      toast({
        title: 'Помилка',
        description: error.message || 'Не вдалося видалити звіт',
        variant: 'destructive',
      });
    },
  });

  // Mutation для перезапису звіту
  const reprocessMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('POST', `/api/reports/${reportId}/reprocess`);
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/reports', reportId] });
      queryClient.invalidateQueries({ queryKey: ['/api/reports'] });
      toast({
        title: 'Звіт перезаписано',
        description: 'Звіт успішно оброблено знову',
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Помилка',
        description: error.message || 'Не вдалося перезаписати звіт',
        variant: 'destructive',
      });
    },
  });

  // Mutation для очищення файлів обірваного звіту
  const clearFilesMutation = useMutation({
    mutationFn: async () => {
      await apiRequest('POST', `/api/reports/${reportId}/clear-files`);
    },
    onSuccess: () => {
      setShowClearFilesDialog(false);
      queryClient.invalidateQueries({ queryKey: ['/api/reports', reportId] });
      queryClient.invalidateQueries({ queryKey: ['/api/reports'] });
      toast({
        title: 'Файли видалено',
        description: 'Всі файли звіту успішно видалено з Google Drive',
      });
    },
    onError: (error: Error) => {
      setShowClearFilesDialog(false);
      toast({
        title: 'Помилка',
        description: error.message || 'Не вдалося видалити файли',
        variant: 'destructive',
      });
    },
  });

  const handleDelete = () => {
    deleteMutation.mutate();
  };

  const handleReprocess = () => {
    reprocessMutation.mutate();
  };

  const handleClearFiles = () => {
    clearFilesMutation.mutate();
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="container max-w-6xl mx-auto px-4 md:px-8 py-8 md:py-12">
          <Link href="/history">
            <Button variant="ghost" size="sm" className="mb-4">
              <ArrowLeft className="h-4 w-4 mr-2" />
              До історії
            </Button>
          </Link>
          <div className="space-y-4">
            <Skeleton className="h-12 w-96" />
            <Skeleton className="h-32 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="min-h-screen bg-background">
        <div className="container max-w-6xl mx-auto px-4 md:px-8 py-8 md:py-12">
          <Link href="/history">
            <Button variant="ghost" size="sm" className="mb-4">
              <ArrowLeft className="h-4 w-4 mr-2" />
              До історії
            </Button>
          </Link>
          <Card>
            <CardContent className="p-12 text-center">
              <FileText className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-2">Звіт не знайдено</h3>
              <p className="text-muted-foreground mb-6">
                Можливо, звіт було видалено або ID невірний
              </p>
              <Link href="/history">
                <Button>До історії</Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container max-w-6xl mx-auto px-4 md:px-8 py-8 md:py-12">
        <header className="mb-8">
          <Link href="/history">
            <Button variant="ghost" size="sm" className="mb-4" data-testid="button-back">
              <ArrowLeft className="h-4 w-4 mr-2" />
              До історії
            </Button>
          </Link>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-3xl md:text-4xl font-bold mb-2" data-testid="text-page-title">
                {report.fileName}
              </h1>
              <div className="flex items-center gap-4 flex-wrap text-sm text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Calendar className="h-4 w-4" />
                  {format(new Date(report.uploadDate), 'dd MMMM yyyy, HH:mm', { locale: uk })}
                </span>
                {report.reportPeriod && (
                  <Badge variant="outline" data-testid="badge-period">
                    {report.reportPeriod}
                  </Badge>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
              <Badge 
                variant={
                  report.status === 'success' ? 'default' : 
                  report.status === 'failed' ? 'destructive' :
                  report.status === 'partial' ? 'outline' :
                  'secondary'
                }
                className={report.status === 'partial' ? 'border-yellow-500 bg-yellow-500/10 text-yellow-700 dark:text-yellow-400' : ''}
                data-testid="badge-status"
              >
                {report.status === 'success' ? (
                  <>
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    Успішно
                  </>
                ) : report.status === 'failed' ? (
                  <>
                    <XCircle className="h-3 w-3 mr-1" />
                    Помилка
                  </>
                ) : report.status === 'processing' ? (
                  <>
                    <XCircle className="h-3 w-3 mr-1 animate-pulse" />
                    Обробка...
                  </>
                ) : (
                  <>
                    <XCircle className="h-3 w-3 mr-1" />
                    Частково
                  </>
                )}
              </Badge>
              {report.originalFileId && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleReprocess}
                  disabled={reprocessMutation.isPending}
                  data-testid="button-reprocess"
                >
                  {reprocessMutation.isPending ? (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                      Обробка...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Перезаписати
                    </>
                  )}
                </Button>
              )}
              {(report.status === 'failed' || report.status === 'partial') && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => setShowClearFilesDialog(true)}
                  disabled={clearFilesMutation.isPending}
                  data-testid="button-clear-files"
                >
                  {clearFilesMutation.isPending ? (
                    <>
                      <Trash2 className="h-4 w-4 mr-2 animate-spin" />
                      Видалення...
                    </>
                  ) : (
                    <>
                      <Trash2 className="h-4 w-4 mr-2" />
                      Видалити файли
                    </>
                  )}
                </Button>
              )}
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setShowDeleteDialog(true)}
                disabled={deleteMutation.isPending}
                data-testid="button-delete"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Видалити звіт
              </Button>
            </div>
          </div>
        </header>

        <Card className="mb-8">
          <CardHeader>
            <CardTitle>Загальна інформація</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Всього артистів</p>
                <p className="text-2xl font-semibold" data-testid="text-total-artists">
                  {report.totalArtists}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground mb-1">Оброблено</p>
                <p className="text-2xl font-semibold" data-testid="text-processed-artists">
                  {report.processedArtists}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {report.errorMessage && (report.status === 'failed' || report.status === 'partial') && (
          <Card className="mb-8 border-destructive">
            <CardHeader>
              <CardTitle className="text-destructive flex items-center gap-2">
                <XCircle className="h-5 w-5" />
                Помилка обробки
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm" data-testid="text-error-message">
                {report.errorMessage}
              </p>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Артисти
            </CardTitle>
            <CardDescription>
              Список усіх артистів у цьому звіті
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!report.artists || report.artists.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                Немає даних про артистів
              </div>
            ) : (
              <div className="space-y-3">
                {report.artists.map((artist, index) => (
                  <div 
                    key={artist.id} 
                    className="flex items-center justify-between gap-4 p-4 rounded-lg border hover-elevate transition-all"
                    data-testid={`artist-item-${index}`}
                  >
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold truncate mb-1" data-testid={`text-artist-name-${index}`}>
                        {artist.artistName}
                      </h3>
                      <div className="flex items-center gap-4 flex-wrap text-sm text-muted-foreground">
                        <span data-testid={`text-filename-${index}`}>{artist.fileName}</span>
                        <span data-testid={`text-rows-${index}`}>{artist.rowCount} записів</span>
                      </div>
                      {artist.error && (
                        <p className="text-sm text-destructive mt-2" data-testid={`text-error-${index}`}>
                          Помилка: {artist.error}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {artist.success && artist.googleDriveLink ? (
                        <a
                          href={artist.googleDriveLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background bg-primary text-primary-foreground hover-elevate active-elevate-2 h-9 px-4"
                          data-testid={`button-drive-link-${index}`}
                        >
                          <ExternalLink className="h-4 w-4 mr-2" />
                          Google Drive
                        </a>
                      ) : (
                        <Badge variant="destructive" data-testid={`badge-error-${index}`}>
                          <XCircle className="h-3 w-3 mr-1" />
                          Помилка
                        </Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="mt-8 text-center">
          <Link href="/">
            <Button variant="outline" data-testid="button-new-report">
              Завантажити новий звіт
            </Button>
          </Link>
        </div>
      </div>

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Видалити звіт?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div>
                <p className="mb-2">Ця дія незворотна. Буде видалено:</p>
                <ul className="list-disc list-inside space-y-1 text-sm">
                  <li>Оригінальний XLSX файл з Google Drive</li>
                  <li>Всі XLS файли артистів ({report?.processedArtists || 0} файлів)</li>
                  <li>Записи з бази даних</li>
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">
              Скасувати
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="button-confirm-delete"
            >
              Так, видалити
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showClearFilesDialog} onOpenChange={setShowClearFilesDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Видалити файли звіту?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div>
                <p className="mb-2">Ця дія видалить всі файли з Google Drive:</p>
                <ul className="list-disc list-inside space-y-1 text-sm">
                  <li>Оригінальний XLSX файл</li>
                  <li>Всі XLS файли артистів ({report?.processedArtists || 0} файлів)</li>
                </ul>
                <p className="mt-2 font-semibold">Запис про звіт залишиться в історії.</p>
                <p className="mt-1 text-xs">Це дозволить прибрати зайві файли, створені під час обірваної обробки.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-clear">
              Скасувати
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleClearFiles}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="button-confirm-clear"
            >
              Так, видалити файли
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
