import { useState } from 'react';
import { Link } from 'wouter';
import { History, FileSpreadsheet, TrendingUp, Users, DollarSign } from 'lucide-react';
import { FileUploadZone } from '@/components/FileUploadZone';
import { ProcessingProgress } from '@/components/ProcessingProgress';
import { ResultsDisplay } from '@/components/ResultsDisplay';
import { ErrorDisplay } from '@/components/ErrorDisplay';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import type { ProcessResult } from '@shared/schema';

interface ProcessingStep {
  id: string;
  label: string;
  status: 'pending' | 'processing' | 'completed';
}

export default function HomePage() {
  const currentDate = new Date();
  const [processResult, setProcessResult] = useState<ProcessResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [progressMessage, setProgressMessage] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>(String(currentDate.getMonth() + 1).padStart(2, '0'));
  const [selectedYear, setSelectedYear] = useState<string>(String(currentDate.getFullYear()));
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [steps, setSteps] = useState<ProcessingStep[]>([
    { id: 'reading', label: 'Читання файлу', status: 'pending' },
    { id: 'splitting', label: 'Розділення звітів', status: 'pending' },
    { id: 'folders', label: 'Створення папок на Google Drive', status: 'pending' },
    { id: 'uploading', label: 'Завантаження файлів', status: 'pending' },
  ]);
  
  const { toast } = useToast();

  const handleFileSelect = (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      toast({
        title: 'Помилка',
        description: 'Файл занадто великий. Максимальний розмір: 10 МБ',
        variant: 'destructive',
      });
      return;
    }

    setSelectedFile(file);
  };

  const updateStep = (stepId: string, status: 'pending' | 'processing' | 'completed') => {
    setSteps(prevSteps =>
      prevSteps.map(step =>
        step.id === stepId ? { ...step, status } : step
      )
    );
  };

  const handleSplit = async () => {
    if (!selectedFile) return;

    setProgress(0);
    setProgressMessage('');
    setProcessResult(null);
    setError(null);
    setIsProcessing(true);
    setSteps(steps.map(s => ({ ...s, status: 'pending' as const })));

    try {
      const formData = new FormData();
      formData.append('report', selectedFile);
      formData.append('month', selectedMonth);
      formData.append('year', selectedYear);

      const response = await fetch('/api/upload-report', {
        method: 'POST',
        body: formData,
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

            if (data.type === 'progress') {
              setProgress(data.progress);
              setProgressMessage(data.message);

              if (data.progress <= 5) {
                updateStep('reading', 'processing');
              } else if (data.progress <= 15) {
                updateStep('reading', 'completed');
                updateStep('splitting', 'processing');
              } else if (data.progress <= 20) {
                updateStep('splitting', 'completed');
                updateStep('folders', 'processing');
              } else if (data.progress < 100) {
                updateStep('folders', 'completed');
                updateStep('uploading', 'processing');
              } else {
                updateStep('uploading', 'completed');
              }
            } else if (data.type === 'complete') {
              setProgress(100);
              setProcessResult(data.processResult);
              updateStep('uploading', 'completed');
              
              toast({
                title: 'Успіх!',
                description: `Оброблено ${data.processResult.processedArtists} з ${data.processResult.totalArtists} артистів`,
              });
            } else if (data.type === 'error') {
              throw new Error(data.message);
            }
          }
        }
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Помилка обробки файлу';
      setError(errorMessage);
      toast({
        title: 'Помилка',
        description: errorMessage,
        variant: 'destructive',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setProcessResult(null);
    setProgress(0);
    setProgressMessage('');
    setSelectedFile(null);
    setError(null);
    setSteps(steps.map(s => ({ ...s, status: 'pending' as const })));
  };

  const isIdle = !isProcessing && !processResult && !error;
  const isSuccess = processResult !== null;
  const isError = error !== null;

  return (
    <div className="min-h-screen bg-background">
      <div className="container max-w-5xl mx-auto px-4 md:px-8 py-8 md:py-12">
        <header className="mb-8 md:mb-12 py-6 md:py-8 border-b space-y-2">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex-1">
              <h1 className="text-3xl md:text-4xl font-bold" data-testid="text-page-title">
                Розділення звітів
              </h1>
              <p className="text-base md:text-lg text-muted-foreground mt-2">
                muzika-distribution.com
              </p>
              <p className="text-sm text-muted-foreground max-w-2xl mt-1">
                Завантажте місячний XLSX звіт для автоматичного розділення на окремі файли для кожного артиста з подальшим завантаженням на Google Drive
              </p>
            </div>
            <div className="flex gap-2">
              <Link href="/analytics">
                <Button variant="outline" data-testid="button-analytics">
                  <TrendingUp className="h-4 w-4 mr-2" />
                  Аналітика
                </Button>
              </Link>
              <Link href="/artist-insights">
                <Button variant="outline" data-testid="button-artist-insights">
                  <Users className="h-4 w-4 mr-2" />
                  Артисти
                </Button>
              </Link>
              <Link href="/royalty-metrics">
                <Button variant="outline" data-testid="button-royalty-metrics">
                  <DollarSign className="h-4 w-4 mr-2" />
                  Роялті
                </Button>
              </Link>
              <Link href="/history">
                <Button variant="outline" data-testid="button-history">
                  <History className="h-4 w-4 mr-2" />
                  Історія
                </Button>
              </Link>
            </div>
          </div>
        </header>

        <main>
          {isIdle && (
            <div className="space-y-6">
              <div className="bg-card rounded-lg border p-6 space-y-4">
                <div>
                  <h2 className="text-xl font-semibold mb-2">Звітний період</h2>
                  <p className="text-sm text-muted-foreground">
                    Оберіть місяць та рік для звітного періоду
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="month-select">Місяць</Label>
                    <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                      <SelectTrigger id="month-select" data-testid="select-month">
                        <SelectValue placeholder="Оберіть місяць" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="01">Січень</SelectItem>
                        <SelectItem value="02">Лютий</SelectItem>
                        <SelectItem value="03">Березень</SelectItem>
                        <SelectItem value="04">Квітень</SelectItem>
                        <SelectItem value="05">Травень</SelectItem>
                        <SelectItem value="06">Червень</SelectItem>
                        <SelectItem value="07">Липень</SelectItem>
                        <SelectItem value="08">Серпень</SelectItem>
                        <SelectItem value="09">Вересень</SelectItem>
                        <SelectItem value="10">Жовтень</SelectItem>
                        <SelectItem value="11">Листопад</SelectItem>
                        <SelectItem value="12">Грудень</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="year-select">Рік</Label>
                    <Select value={selectedYear} onValueChange={setSelectedYear}>
                      <SelectTrigger id="year-select" data-testid="select-year">
                        <SelectValue placeholder="Оберіть рік" />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 6 }, (_, i) => {
                          const year = currentDate.getFullYear() - 3 + i;
                          return (
                            <SelectItem key={year} value={String(year)}>
                              {year}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/50 p-3 rounded-md">
                  <span className="font-medium">Обраний період:</span>
                  <span className="font-mono font-semibold" data-testid="text-selected-period">
                    {selectedMonth}-{selectedYear}
                  </span>
                </div>
              </div>
              
              {!selectedFile ? (
                <FileUploadZone 
                  onFileSelect={handleFileSelect}
                  disabled={isProcessing}
                />
              ) : (
                <div className="space-y-4">
                  <div className="bg-card rounded-lg border p-6">
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div className="flex items-center gap-4 flex-1">
                        <div className="rounded-full bg-primary/10 p-3">
                          <FileSpreadsheet className="h-6 w-6 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-lg mb-1">Файл обрано</h3>
                          <p className="text-sm text-muted-foreground truncate" data-testid="text-selected-filename">
                            {selectedFile.name}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            Розмір: {(selectedFile.size / 1024 / 1024).toFixed(2)} МБ
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedFile(null)}
                        data-testid="button-remove-file"
                      >
                        Змінити файл
                      </Button>
                    </div>
                  </div>

                  <div className="flex justify-center">
                    <Button
                      size="lg"
                      onClick={handleSplit}
                      disabled={isProcessing}
                      className="px-12"
                      data-testid="button-split-report"
                    >
                      <FileSpreadsheet className="h-5 w-5 mr-2" />
                      Розділити звіт
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {isProcessing && (
            <ProcessingProgress
              steps={steps}
              progress={progress}
              message={progressMessage}
            />
          )}

          {isSuccess && processResult && (
            <ResultsDisplay
              result={processResult}
              onReset={handleReset}
            />
          )}

          {isError && error && (
            <ErrorDisplay
              error={error}
              onReset={handleReset}
            />
          )}
        </main>

        <footer className="mt-12 md:mt-16 pt-8 border-t text-center text-sm text-muted-foreground">
          <p>© 2025 muzika-distribution.com. Всі права захищено.</p>
        </footer>
      </div>
    </div>
  );
}
