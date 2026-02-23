import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface ErrorDisplayProps {
  error: string;
  onReset: () => void;
}

export function ErrorDisplay({ error, onReset }: ErrorDisplayProps) {
  return (
    <Card className="p-8 border-destructive/20 bg-destructive/5">
      <div className="flex flex-col items-center text-center space-y-6">
        <div className="rounded-full bg-destructive/10 p-6">
          <AlertCircle className="h-12 w-12 text-destructive" data-testid="icon-error" />
        </div>
        
        <div className="space-y-2 max-w-md">
          <h3 className="text-2xl font-semibold text-destructive">
            Помилка обробки
          </h3>
          <p className="text-sm text-muted-foreground" data-testid="text-error-message">
            {error}
          </p>
        </div>

        <Button
          size="lg"
          variant="outline"
          onClick={onReset}
          className="gap-2"
          data-testid="button-try-again"
        >
          <RotateCcw className="h-4 w-4" />
          Спробувати знову
        </Button>
      </div>
    </Card>
  );
}
