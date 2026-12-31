"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { analyzeRequestSchema } from "@/lib/schemas/analysis";
import {
  AnalysisApiError,
  analyzeRequestApi,
} from "@/features/brief-analysis/services/analysis-api";
import type { BriefAnalysisResult, BriefAnalysisStatus } from "@/types";

export interface BriefAnalysisErrorState {
  message: string;
  code: string;
  details?: string[];
}

export function useBriefAnalysis(options?: {
  onAnalysisCreated?: (result: BriefAnalysisResult) => void;
}) {
  const [requestText, setRequestTextState] = useState("");
  const [status, setStatus] = useState<BriefAnalysisStatus>("idle");
  const [analysis, setAnalysis] = useState<BriefAnalysisResult | null>(null);
  const [error, setError] = useState<BriefAnalysisErrorState | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const onCreatedRef = useRef(options?.onAnalysisCreated);
  useEffect(() => {
    onCreatedRef.current = options?.onAnalysisCreated;
  }, [options?.onAnalysisCreated]);

  const setRequestText = useCallback((value: string) => {
    setRequestTextState(value);
    setValidationError(null);
  }, []);

  const submit = useCallback(async () => {
    if (inFlightRef.current) return;

    const validation = analyzeRequestSchema.safeParse({ requestText });
    if (!validation.success) {
      setValidationError(
        validation.error.issues[0]?.message ??
          "Please enter a valid client request."
      );
      return;
    }

    setValidationError(null);
    setError(null);
    setStatus("loading");
    inFlightRef.current = true;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await analyzeRequestApi(
        validation.data.requestText,
        controller.signal
      );
      setAnalysis(result);
      setStatus("success");
      onCreatedRef.current?.(result);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setStatus(analysis ? "success" : "idle");
        return;
      }

      if (err instanceof AnalysisApiError) {
        setError({
          message: err.message,
          code: err.code,
          details: err.details,
        });
      } else {
        setError({
          message: "Something went wrong while analysing the request. Please try again.",
          code: "UNKNOWN_ERROR",
        });
      }
      setStatus("error");
    } finally {
      inFlightRef.current = false;
      abortControllerRef.current = null;
    }
  }, [requestText, analysis]);

  const updateAnalysis = useCallback((updated: BriefAnalysisResult) => {
    setAnalysis(updated);
  }, []);

  const dismissError = useCallback(() => {
    setError(null);
    setStatus(analysis ? "success" : "idle");
  }, [analysis]);

  const reset = useCallback(() => {
    abortControllerRef.current?.abort();
    inFlightRef.current = false;
    setAnalysis(null);
    setError(null);
    setValidationError(null);
    setStatus("idle");
    setRequestTextState("");
  }, []);

  const loadSavedAnalysis = useCallback(
    (savedRequest: string, savedAnalysis: BriefAnalysisResult) => {
      abortControllerRef.current?.abort();
      inFlightRef.current = false;
      setRequestTextState(savedRequest);
      setAnalysis(savedAnalysis);
      setError(null);
      setValidationError(null);
      setStatus("success");
    },
    []
  );

  return {
    requestText,
    setRequestText,
    status,
    isLoading: status === "loading",
    analysis,
    error,
    validationError,
    submit,
    updateAnalysis,
    loadSavedAnalysis,
    dismissError,
    reset,
  };
}
