import React, { useState } from 'react';
import { X, Map, GitMerge, FileCode2, LayoutTemplate, Sparkles, ArrowRight, CheckCircle2, Navigation, Activity } from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';

const TOUR_STEPS = [
  {
    title: "Welcome to Freight Modeler",
    description: "Your all-in-one platform for orchestrating logistics operations, mapping trade decisions, and building structured forms.",
    icon: <Map className="w-12 h-12 text-blue-500" />,
    color: "bg-blue-50 dark:bg-blue-950",
    iconBg: "bg-blue-100 dark:bg-blue-900",
  },
  {
    title: "Primary Navigation",
    description: "Use the top navigation bar to seamlessly switch between BPMN (Processes), DMN (Decisions), and Forms (UI) to build interconnected models.",
    icon: (
      <div className="flex space-x-2">
        <GitMerge className="w-8 h-8 text-indigo-500" />
        <FileCode2 className="w-8 h-8 text-emerald-500" />
      </div>
    ),
    color: "bg-indigo-50 dark:bg-indigo-950",
    iconBg: "bg-indigo-100 dark:bg-indigo-900",
  },
  {
    title: "Templates & Validation",
    description: "Kickstart your journey with DCSA-compliant blueprints in the Dashboard, and validate your model flows in the Insights tab.",
    icon: (
      <div className="flex space-x-2">
        <LayoutTemplate className="w-8 h-8 text-amber-500" />
        <Activity className="w-8 h-8 text-rose-500" />
      </div>
    ),
    color: "bg-amber-50 dark:bg-amber-950",
    iconBg: "bg-amber-100 dark:bg-amber-900",
  }
];

export default function QuickStartTourModal() {
  const hasSeenTour = useWorkspaceStore((state) => state.hasSeenTour);
  const setHasSeenTour = useWorkspaceStore((state) => state.setHasSeenTour);
  const [currentStep, setCurrentStep] = useState(0);

  if (hasSeenTour) return null;

  const handleNext = () => {
    if (currentStep < TOUR_STEPS.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      setHasSeenTour(true);
    }
  };

  const handleSkip = () => {
    setHasSeenTour(true);
  };

  const step = TOUR_STEPS[currentStep];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/60 backdrop-blur-sm p-4 animate-fade-in">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col transform transition-all">
        
        {/* Dynamic Header Area */}
        <div className={`h-40 flex items-center justify-center transition-colors duration-500 ${step.color} relative`}>
          <button 
            onClick={handleSkip}
            className="absolute top-4 right-4 p-1.5 bg-white/50 dark:bg-gray-900/50 hover:bg-white dark:hover:bg-gray-800 rounded-full text-gray-500 dark:text-gray-400 transition-colors backdrop-blur-md"
            title="Skip Tour"
          >
            <X className="w-5 h-5" />
          </button>
          
          <div className={`p-4 rounded-2xl ${step.iconBg} shadow-sm transform scale-110`}>
            {step.icon}
          </div>
        </div>

        {/* Content Area */}
        <div className="p-8 flex flex-col items-center text-center">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-3 tracking-tight">
            {step.title}
          </h2>
          <p className="text-gray-600 dark:text-gray-400 leading-relaxed mb-8">
            {step.description}
          </p>

          {/* Progress Indicators */}
          <div className="flex items-center space-x-2 mb-8">
            {TOUR_STEPS.map((_, idx) => (
              <div 
                key={idx} 
                className={`h-2 rounded-full transition-all duration-300 ${
                  idx === currentStep 
                    ? 'w-8 bg-blue-600 dark:bg-blue-500' 
                    : 'w-2 bg-gray-200 dark:bg-gray-700'
                }`}
              />
            ))}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between w-full">
            <button 
              onClick={handleSkip}
              className="px-4 py-2 text-sm font-semibold text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
            >
              Skip Tour
            </button>
            <button 
              onClick={handleNext}
              className="flex items-center space-x-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-bold shadow-xs transition-colors"
            >
              <span>{currentStep === TOUR_STEPS.length - 1 ? 'Get Started' : 'Next Step'}</span>
              {currentStep === TOUR_STEPS.length - 1 ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
        
      </div>
    </div>
  );
}
