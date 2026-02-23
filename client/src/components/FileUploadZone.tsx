import { useCallback } from 'react';
import { Upload, FileSpreadsheet } from 'lucide-react';
import { Card } from '@/components/ui/card';

interface FileUploadZoneProps {
  onFileSelect: (file: File) => void;
  disabled?: boolean;
}

export function FileUploadZone({ onFileSelect, disabled }: FileUploadZoneProps) {
  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (disabled) return;
    
    const file = e.dataTransfer.files[0];
    if (file && (file.name.endsWith('.xlsx') || file.name.endsWith('.xls'))) {
      onFileSelect(file);
    }
  }, [onFileSelect, disabled]);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleFileInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelect(file);
    }
  }, [onFileSelect]);

  return (
    <div
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      className="w-full"
      data-testid="dropzone-area"
    >
      <Card className={`min-h-64 flex flex-col items-center justify-center p-8 border-2 border-dashed transition-all hover-elevate ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
        <div className="flex flex-col items-center space-y-4 text-center">
          <div className="rounded-full bg-primary/10 p-6">
            <FileSpreadsheet className="h-12 w-12 text-primary" data-testid="icon-upload" />
          </div>
          
          <div className="space-y-2">
            <h3 className="text-xl font-semibold">
              Завантажте місячний звіт
            </h3>
            <p className="text-sm text-muted-foreground max-w-md">
              Перетягніть XLSX файл сюди або натисніть, щоб вибрати файл з вашого комп'ютера
            </p>
          </div>

          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Upload className="h-4 w-4" />
            <span>Підтримуються файли .xlsx та .xls до 10 МБ</span>
          </div>

          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={handleFileInputChange}
            className="hidden"
            id="file-upload"
            disabled={disabled}
            data-testid="input-file"
          />
          <label
            htmlFor="file-upload"
            className={`inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none ring-offset-background bg-primary text-primary-foreground hover-elevate active-elevate-2 h-10 py-2 px-6 ${disabled ? 'pointer-events-none' : 'cursor-pointer'}`}
            data-testid="button-choose-file"
          >
            Вибрати файл
          </label>
        </div>
      </Card>
    </div>
  );
}
