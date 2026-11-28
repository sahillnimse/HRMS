import { Link } from 'react-router-dom'
import { Network, Sparkles, Upload } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'

export function DashboardEmptyOnboarding() {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card animate-fade-in">
      <div className="grid grid-cols-1 items-center gap-8 p-8 lg:grid-cols-12 lg:p-10">
        <div className="space-y-4 lg:col-span-7">
          <Badge variant="brand">
            <Sparkles size={12} />
            Get Started
          </Badge>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            Turn any resume into a structured dossier &amp; interactive skill network
          </h2>
          <p className="max-w-xl text-sm leading-6 text-muted-foreground">
            Upload a PDF or DOCX resume. HRMS AI parses work history, education, and skills, maps
            how skills connect to roles in an interactive network graph, and lets your HR team
            review before saving.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button asChild size="lg" className="shadow-glow">
              <Link to="/upload">
                <Upload size={17} />
                Upload First Resume
              </Link>
            </Button>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-brand-200/70 mesh-hero p-5 bg-dots dark:border-brand-400/30">
            <div className="mb-3 flex items-center justify-between text-xs font-semibold text-brand-700 dark:text-brand-300">
              <span className="inline-flex items-center gap-1.5">
                <Network size={14} />
                Live Network Preview
              </span>
              <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] text-muted-foreground shadow-sm">
                Auto-generated on upload
              </span>
            </div>
            <svg viewBox="0 0 360 190" className="w-full" aria-hidden="true">
              <g stroke="hsl(var(--border))" strokeWidth={1.5}>
                <line x1="180" y1="95" x2="72" y2="48" />
                <line x1="180" y1="95" x2="64" y2="142" />
                <line x1="180" y1="95" x2="292" y2="45" />
                <line x1="180" y1="95" x2="305" y2="108" />
                <line x1="180" y1="95" x2="255" y2="158" />
              </g>
              <path
                d="M 72 48 Q 182 18 292 45"
                fill="none"
                stroke="#0f9d8a"
                strokeWidth={1.6}
                strokeDasharray="4 4"
                className="animate-dash"
              />
              <g>
                <circle cx="180" cy="95" r="26" fill="#0d8274" />
                <text x="180" y="99" textAnchor="middle" fill="#fff" fontSize="11" fontWeight="700">
                  CV
                </text>
                <circle cx="72" cy="48" r="18" fill="#edfaf7" stroke="#0f9d8a" strokeWidth="1.8" />
                <text x="72" y="52" textAnchor="middle" fill="#0b685e" fontSize="9" fontWeight="700">
                  ROLE
                </text>
                <circle cx="64" cy="142" r="16" fill="#fffbeb" stroke="#d97706" strokeWidth="1.8" />
                <text x="64" y="146" textAnchor="middle" fill="#78350f" fontSize="9" fontWeight="700">
                  EDU
                </text>
                <circle cx="292" cy="45" r="17" fill="#fff4f2" stroke="#f25c43" strokeWidth="1.8" />
                <text x="292" y="49" textAnchor="middle" fill="#bc331d" fontSize="9" fontWeight="700">
                  TECH
                </text>
                <circle cx="305" cy="108" r="16" fill="#ecfdf5" stroke="#059669" strokeWidth="1.8" />
                <text x="305" y="112" textAnchor="middle" fill="#064e3b" fontSize="9" fontWeight="700">
                  TOOL
                </text>
                <circle cx="255" cy="158" r="15" fill="#f0f9ff" stroke="#0284c7" strokeWidth="1.8" />
                <text x="255" y="162" textAnchor="middle" fill="#075985" fontSize="9" fontWeight="700">
                  CERT
                </text>
              </g>
            </svg>
          </div>
        </div>
      </div>
    </div>
  )
}
