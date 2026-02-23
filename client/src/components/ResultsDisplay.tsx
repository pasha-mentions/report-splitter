import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CheckCircle2, ExternalLink, FolderOpen, FileSpreadsheet, AlertCircle, RotateCcw } from 'lucide-react';
import type { ProcessResult } from '@shared/schema';

interface ResultsDisplayProps {
  result: ProcessResult;
  onReset: () => void;
}

export function ResultsDisplay({ result, onReset }: ResultsDisplayProps) {
  const successfulResults = result.results.filter(r => r.success);
  const failedResults = result.results.filter(r => !r.success);

  return (
    <div className="space-y-6">
      {/* Summary Card */}
      <Card className="p-8 border-primary/20 bg-primary/5">
        <div className="flex items-start gap-4">
          <div className="rounded-full bg-primary p-3">
            <CheckCircle2 className="h-8 w-8 text-primary-foreground" data-testid="icon-success" />
          </div>
          
          <div className="flex-1 space-y-2">
            <h3 className="text-2xl font-semibold">
              Обробку завершено успішно!
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Всього артистів</p>
                <p className="text-3xl font-bold" data-testid="text-total-artists">{result.totalArtists}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Оброблено успішно</p>
                <p className="text-3xl font-bold text-primary" data-testid="text-processed-artists">{successfulResults.length}</p>
              </div>
              {result.reportPeriod && (
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Звітний період</p>
                  <p className="text-3xl font-bold" data-testid="text-report-period">{result.reportPeriod}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* Successful Results */}
      {successfulResults.length > 0 && (
        <div className="space-y-4">
          <h4 className="text-lg font-semibold flex items-center gap-2">
            <FolderOpen className="h-5 w-5" />
            Звіти артистів
          </h4>
          
          <div className="grid grid-cols-1 gap-4">
            {successfulResults.map((artistResult, index) => (
              <Card
                key={index}
                className="p-6 hover-elevate transition-all"
                data-testid={`card-artist-${index}`}
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <div className="rounded-lg bg-primary/10 p-3 flex-shrink-0">
                      <FileSpreadsheet className="h-6 w-6 text-primary" />
                    </div>
                    
                    <div className="flex-1 min-w-0 space-y-1">
                      <h5 className="text-lg font-medium truncate" data-testid={`text-artist-name-${index}`}>
                        {artistResult.artistName}
                      </h5>
                      <p className="text-sm text-muted-foreground font-mono truncate" data-testid={`text-file-name-${index}`}>
                        {artistResult.fileName}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {artistResult.rowCount} {artistResult.rowCount === 1 ? 'запис' : artistResult.rowCount < 5 ? 'записи' : 'записів'}
                      </p>
                    </div>
                  </div>

                  {artistResult.googleDriveLink && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-shrink-0"
                      asChild
                      data-testid={`link-google-drive-${index}`}
                    >
                      <a
                        href={artistResult.googleDriveLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2"
                      >
                        <span>Відкрити в Drive</span>
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Failed Results */}
      {failedResults.length > 0 && (
        <div className="space-y-4">
          <h4 className="text-lg font-semibold flex items-center gap-2 text-destructive">
            <AlertCircle className="h-5 w-5" />
            Помилки обробки
          </h4>
          
          <div className="grid grid-cols-1 gap-4">
            {failedResults.map((artistResult, index) => (
              <Card
                key={index}
                className="p-6 border-destructive/20 bg-destructive/5"
                data-testid={`card-error-${index}`}
              >
                <div className="space-y-2">
                  <h5 className="text-lg font-medium">
                    {artistResult.artistName}
                  </h5>
                  <p className="text-sm text-destructive" data-testid={`text-error-${index}`}>
                    {artistResult.error || 'Невідома помилка'}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Reset Button */}
      <div className="flex justify-center pt-4">
        <Button
          size="lg"
          variant="outline"
          onClick={onReset}
          className="gap-2"
          data-testid="button-upload-new"
        >
          <RotateCcw className="h-4 w-4" />
          Завантажити новий звіт
        </Button>
      </div>
    </div>
  );
}
