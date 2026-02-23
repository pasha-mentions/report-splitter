import { useEffect } from "react";
import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import HomePage from "@/pages/HomePage";
import HistoryPage from "@/pages/HistoryPage";
import AnalyticsPage from "@/pages/AnalyticsPage";
import ArtistInsightsPage from "@/pages/ArtistInsightsPage";
import RoyaltyMetricsPage from "@/pages/RoyaltyMetricsPage";
import ReportDetailPage from "@/pages/ReportDetailPage";
import NotFound from "@/pages/not-found";

function Router() {
  return (
    <Switch>
      <Route path="/" component={HomePage} />
      <Route path="/history" component={HistoryPage} />
      <Route path="/analytics" component={AnalyticsPage} />
      <Route path="/artist-insights" component={ArtistInsightsPage} />
      <Route path="/royalty-metrics" component={RoyaltyMetricsPage} />
      <Route path="/history/:id" component={ReportDetailPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  // Автоматично застосовуємо темну тему
  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
