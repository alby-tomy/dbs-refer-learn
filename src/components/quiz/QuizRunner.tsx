"use client";

import { useState } from "react";
import { CheckCircle, XCircle, ArrowRight, RotateCcw, Trophy } from "lucide-react";
import type { Quiz } from "@/lib/quizzes";

interface QuizRunnerProps {
  quiz: Quiz;
}

export function QuizRunner({ quiz }: QuizRunnerProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  const question = quiz.questions[currentIndex];
  const isCorrect = selectedIndex === question.correctIndex;

  function handleSelect(index: number) {
    if (answered) return;
    setSelectedIndex(index);
    setAnswered(true);
    if (index === question.correctIndex) {
      setScore((s) => s + 1);
    }
  }

  function handleNext() {
    if (currentIndex < quiz.questions.length - 1) {
      setCurrentIndex((i) => i + 1);
      setSelectedIndex(null);
      setAnswered(false);
    } else {
      setFinished(true);
    }
  }

  function handleRestart() {
    setCurrentIndex(0);
    setSelectedIndex(null);
    setAnswered(false);
    setScore(0);
    setFinished(false);
  }

  if (finished) {
    const percentage = Math.round((score / quiz.questions.length) * 100);
    return (
      <div className="glass-card p-8 text-center">
        <Trophy className="mx-auto mb-4 h-12 w-12 text-accent-cyan" />
        <h2 className="mb-2 text-2xl font-bold">Quiz Complete!</h2>
        <p className="mb-6 text-muted">
          You scored <span className="text-2xl font-bold text-accent-cyan">{score}</span> out of{" "}
          {quiz.questions.length} ({percentage}%)
        </p>
        <div className="mb-6 h-3 overflow-hidden rounded-full bg-card-border">
          <div
            className="h-full rounded-full bg-gradient-to-r from-accent-cyan to-accent-purple transition-all"
            style={{ width: `${percentage}%` }}
          />
        </div>
        <p className="mb-6 text-sm text-muted">
          {percentage >= 80
            ? "Excellent! You have a strong grasp of this topic."
            : percentage >= 60
              ? "Good effort! Review the explanations for questions you missed."
              : "Keep learning! Re-read the related guides and try again."}
        </p>
        <button
          onClick={handleRestart}
          className="inline-flex items-center gap-2 rounded-xl bg-accent-cyan/20 px-6 py-3 text-sm font-medium text-accent-cyan neon-border hover:bg-accent-cyan/30"
        >
          <RotateCcw className="h-4 w-4" />
          Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Progress */}
      <div className="flex items-center justify-between text-sm text-muted">
        <span>
          Question {currentIndex + 1} of {quiz.questions.length}
        </span>
        <span>Score: {score}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-card-border">
        <div
          className="h-full rounded-full bg-accent-cyan transition-all"
          style={{ width: `${((currentIndex + (answered ? 1 : 0)) / quiz.questions.length) * 100}%` }}
        />
      </div>

      {/* Question */}
      <div className="glass-card p-6 sm:p-8">
        <h2 className="mb-6 text-lg font-semibold leading-relaxed sm:text-xl">{question.question}</h2>

        <div className="space-y-3">
          {question.options.map((option, index) => {
            let style = "border-card-border hover:border-accent-cyan/30 hover:bg-accent-cyan/5";
            if (answered) {
              if (index === question.correctIndex) {
                style = "border-accent-green/50 bg-accent-green/10";
              } else if (index === selectedIndex) {
                style = "border-accent-pink/50 bg-accent-pink/10";
              } else {
                style = "border-card-border opacity-50";
              }
            } else if (selectedIndex === index) {
              style = "border-accent-cyan/50 bg-accent-cyan/10";
            }

            return (
              <button
                key={index}
                onClick={() => handleSelect(index)}
                disabled={answered}
                className={`flex w-full items-center gap-3 rounded-lg border p-4 text-left text-sm transition-all ${style}`}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-current/30 text-xs font-medium">
                  {String.fromCharCode(65 + index)}
                </span>
                <span>{option}</span>
                {answered && index === question.correctIndex && (
                  <CheckCircle className="ml-auto h-5 w-5 shrink-0 text-accent-green" />
                )}
                {answered && index === selectedIndex && index !== question.correctIndex && (
                  <XCircle className="ml-auto h-5 w-5 shrink-0 text-accent-pink" />
                )}
              </button>
            );
          })}
        </div>

        {answered && (
          <div
            className={`mt-6 rounded-lg border p-4 text-sm ${
              isCorrect
                ? "border-accent-green/30 bg-accent-green/10 text-accent-green"
                : "border-accent-pink/30 bg-accent-pink/10 text-accent-pink"
            }`}
          >
            <strong>{isCorrect ? "Correct!" : "Incorrect."}</strong> {question.explanation}
          </div>
        )}
      </div>

      {answered && (
        <div className="flex justify-end">
          <button
            onClick={handleNext}
            className="inline-flex items-center gap-2 rounded-xl bg-accent-cyan/20 px-6 py-3 text-sm font-medium text-accent-cyan hover:bg-accent-cyan/30"
          >
            {currentIndex < quiz.questions.length - 1 ? "Next Question" : "See Results"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
