import { SuccessTickHost } from "./components/SuccessTick";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";
import { ThemeProvider } from "./components/ThemeProvider";
import { AppPreferencesProvider } from "./components/AppPreferencesProvider";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./queryClient";
import { initAccent } from "./lib/accent";
import { MotionConfig } from "motion/react";

// Before the first render, so the page never paints in the wrong accent.
initAccent();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <AppPreferencesProvider>
            {/* Every motion animation follows the system's reduce-motion setting. */}
            <MotionConfig reducedMotion="user">
              <App />
              <SuccessTickHost />
            </MotionConfig>
          </AppPreferencesProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </BrowserRouter>
  </React.StrictMode>
);
