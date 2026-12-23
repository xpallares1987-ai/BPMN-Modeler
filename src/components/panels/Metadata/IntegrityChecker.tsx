import React, { useMemo } from 'react';
import { ShieldAlert, CheckCircle } from 'lucide-react';
import { useValidation } from '../../../context/ValidationContext';

export const IntegrityChecker: React.FC = () => {
  const { validationErrors } = useValidation();

  const renderedErrors = useMemo(() => {
    if (validationErrors.length === 0) return null;
    
    return validationErrors.map((err, idx) => {
      const isError = typeof err === 'string' && err.startsWith('ERROR');
      const msg = typeof err === 'string' ? err.replace(/^(ERROR|WARNING):\s*/, '') : 'Unknown issue';
      return (
        <div key={idx} className={`p-2 rounded border text-[10px] leading-tight ${isError ? 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-900/30 text-red-700 dark:text-red-300' : 'bg-amber-50 dark:bg-amber-900/10 border-amber-200 dark:border-amber-900/30 text-amber-700 dark:text-amber-300'}`}>
          <span className="font-bold mr-1">{isError ? 'Error:' : 'Warning:'}</span>
          {msg}
        </div>
      );
    });
  }, [validationErrors]);

  return (
    <div className="pt-4 mt-4 border-t border-gray-100 dark:border-gray-800">
      <h3 className="text-xs font-bold text-gray-800 dark:text-gray-200 mb-2 flex items-center">
        <ShieldAlert className="w-3.5 h-3.5 mr-1.5 text-rose-500" />
        Workflow Integrity Checker
      </h3>
      {validationErrors.length > 0 ? (
        <div className="space-y-2 max-h-40 overflow-y-auto pr-1 custom-scrollbar">
          {renderedErrors}
        </div>
      ) : (
        <div className="flex items-center gap-2 p-2 bg-green-50 dark:bg-green-900/10 border border-green-200 dark:border-green-900/30 rounded text-[10px] text-green-700 dark:text-green-400">
          <CheckCircle className="w-3.5 h-3.5" />
          <span>All integrity checks passed! No violations detected.</span>
        </div>
      )}
    </div>
  );
};
