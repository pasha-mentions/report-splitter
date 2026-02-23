import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { CheckCircle2, Circle, Loader2 } from 'lucide-react';

interface ProcessingStep {
  id: string;
  label: string;
  status: 'pending' | 'processing' | 'completed';
}

interface ProcessingProgressProps {
  steps: ProcessingStep[];
  progress: number;
  currentStep?: string;
  message?: string;
}

export function ProcessingProgress({ steps, progress, currentStep, message }: ProcessingProgressProps) {
  return (
    <Card className="p-8 space-y-6">
      <div className="text-center space-y-2">
        <h3 className="text-2xl font-semibold">
          Обробка звіту
        </h3>
        <p className="text-muted-foreground">
          {message || 'Зачекайте, будь ласка, поки система обробляє ваш звіт'}
        </p>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Прогрес</span>
          <span className="text-lg font-semibold" data-testid="text-progress-percentage">
            {Math.round(progress)}%
          </span>
        </div>
        
        <Progress value={progress} className="h-2" data-testid="progress-bar" />
      </div>

      <div className="space-y-3">
        {steps.map((step) => (
          <div
            key={step.id}
            className={`flex items-center gap-3 p-4 rounded-lg border transition-all ${
              step.status === 'processing' ? 'bg-primary/5 border-primary/20' : ''
            }`}
            data-testid={`step-${step.id}`}
          >
            {step.status === 'completed' ? (
              <CheckCircle2 className="h-5 w-5 text-primary flex-shrink-0" data-testid={`icon-step-${step.id}-complete`} />
            ) : step.status === 'processing' ? (
              <Loader2 className="h-5 w-5 text-primary animate-spin flex-shrink-0" data-testid={`icon-step-${step.id}-processing`} />
            ) : (
              <Circle className="h-5 w-5 text-muted-foreground flex-shrink-0" data-testid={`icon-step-${step.id}-pending`} />
            )}
            
            <span className={`text-sm font-medium ${
              step.status === 'completed' ? 'text-foreground' :
              step.status === 'processing' ? 'text-primary' :
              'text-muted-foreground'
            }`}>
              {step.label}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
