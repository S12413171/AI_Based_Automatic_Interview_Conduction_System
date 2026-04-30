function LoadingState({ label = "Loading..." }) {
  return (
    <div className="flex items-center justify-center py-10">
      <div className="flex items-center gap-3 text-sm text-slate-500 dark:text-slate-300">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-brand-600" />
        {label}
      </div>
    </div>
  );
}

export default LoadingState;
