import type { ReactNode } from 'react'
import { motion } from 'framer-motion'

export default function PageMotion({ children }: { children: ReactNode }) {
  return (
    <motion.div
      className="page-content"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -5 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  )
}
