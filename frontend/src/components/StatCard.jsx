import { motion } from "framer-motion";
import clsx from "clsx";

function StatCard({ label, value, icon, color = "brand" }) {
  const colorMap = {
    brand: "bg-brand-100 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400",
    green: "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400",
    blue: "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400",
    orange: "bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400",
    purple: "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400",
  };

  return (
    <motion.div 
      whileHover={{ y: -4, scale: 1.01 }}
      transition={{ type: "spring", stiffness: 300, damping: 20 }}
      className="card p-6 flex flex-col relative overflow-hidden group"
    >
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400">
          {label}
        </h3>
        <div className={clsx("p-2.5 rounded-xl transition-colors", colorMap[color] || colorMap.brand)}>
          {icon}
        </div>
      </div>
      
      <div className="flex items-baseline gap-2">
        <p className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">
          {value ?? "-"}
        </p>
      </div>

      {/* Decorative background element on hover */}
      <div className="absolute -bottom-6 -right-6 w-24 h-24 bg-gradient-to-br from-transparent to-gray-100 dark:to-gray-700/20 rounded-full blur-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
    </motion.div>
  );
}

export default StatCard;
