import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/lib/queryClient'
import { AuthProvider } from '@/contexts/AuthContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { BlindModeProvider } from '@/contexts/BlindModeContext'
import { ToastProvider } from '@/components/ui/Toast'
import { ErrorBoundary } from '@/components/ui/ErrorBoundary'
import { PageSkeleton } from '@/components/ui/Skeleton'
import { AppShell } from '@/components/layout/AppShell'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import type { UserRole } from '@/types'

// Route-level code splitting (Phase A3)
const LoginPage = lazy(() => import('@/pages/LoginPage'))
const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const CandidatesPage = lazy(() => import('@/pages/CandidatesPage'))
const JobsPage = lazy(() => import('@/pages/JobsPage'))
const JobDetailPage = lazy(() => import('@/pages/JobDetailPage'))
const UploadPage = lazy(() => import('@/pages/UploadPage'))
const ReviewPage = lazy(() => import('@/pages/ReviewPage'))
const CandidateDetailPage = lazy(() => import('@/pages/CandidateDetailPage'))
const CompareCandidatesPage = lazy(() => import('@/pages/CompareCandidatesPage'))
const PrivacyPage = lazy(() => import('@/pages/PrivacyPage'))
const InterviewsPage = lazy(() => import('@/pages/InterviewsPage'))
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage'))
const SettingsPage = lazy(() => import('@/pages/SettingsPage'))
const AccountPage = lazy(() => import('@/pages/AccountPage'))
const TeamPage = lazy(() => import('@/pages/TeamPage'))
const AuditPage = lazy(() => import('@/pages/AuditPage'))
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage'))
const TalentPoolsPage = lazy(() => import('@/pages/TalentPoolsPage'))
const CareersPage = lazy(() => import('@/pages/CareersPage'))
const RequisitionsPage = lazy(() => import('@/pages/RequisitionsPage'))

function ShellRoute({
  children,
  scope,
  allowedRoles,
}: {
  children: ReactNode
  scope: string
  allowedRoles?: UserRole[]
}) {
  return (
    <ProtectedRoute allowedRoles={allowedRoles}>
      <AppShell>
        <ErrorBoundary scope={scope}>
          <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
        </ErrorBoundary>
      </AppShell>
    </ProtectedRoute>
  )
}

function App() {
  return (
    <ErrorBoundary scope="HRMS AI">
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ThemeProvider>
            <BlindModeProvider>
              <ToastProvider>
                <BrowserRouter>
                  <Routes>
                    <Route
                      path="/login"
                      element={
                        <ErrorBoundary scope="Sign In">
                          <Suspense fallback={<div className="min-h-screen bg-background" />}>
                            <LoginPage />
                          </Suspense>
                        </ErrorBoundary>
                      }
                    />
                    <Route
                      path="/careers"
                      element={
                        <ErrorBoundary scope="Public Careers">
                          <Suspense fallback={<div className="min-h-screen bg-background" />}>
                            <CareersPage />
                          </Suspense>
                        </ErrorBoundary>
                      }
                    />
                    <Route
                      path="/"
                      element={
                        <ShellRoute scope="Dashboard">
                          <DashboardPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/candidates"
                      element={
                        <ShellRoute scope="Candidates">
                          <CandidatesPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/jobs"
                      element={
                        <ShellRoute scope="Jobs">
                          <JobsPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/jobs/:id"
                      element={
                        <ShellRoute scope="Job Detail">
                          <JobDetailPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/upload"
                      element={
                        <ShellRoute scope="Upload Resume" allowedRoles={['admin', 'recruiter']}>
                          <UploadPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/review"
                      element={
                        <ShellRoute scope="Review Resume" allowedRoles={['admin', 'recruiter']}>
                          <ReviewPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/candidates/:id"
                      element={
                        <ShellRoute scope="Candidate Detail">
                          <CandidateDetailPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/compare"
                      element={
                        <ShellRoute scope="Compare Candidates">
                          <CompareCandidatesPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/interviews"
                      element={
                        <ShellRoute scope="Interviews">
                          <InterviewsPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/analytics"
                      element={
                        <ShellRoute scope="Analytics">
                          <AnalyticsPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/privacy"
                      element={
                        <ShellRoute scope="Privacy & DPDP" allowedRoles={['admin']}>
                          <PrivacyPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/settings"
                      element={
                        <ShellRoute scope="Settings" allowedRoles={['admin', 'recruiter']}>
                          <SettingsPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/account"
                      element={
                        <ShellRoute scope="My Account">
                          <AccountPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/team"
                      element={
                        <ShellRoute scope="Workspace Team" allowedRoles={['admin']}>
                          <TeamPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/audit"
                      element={
                        <ShellRoute scope="Audit Logs" allowedRoles={['admin']}>
                          <AuditPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/notifications"
                      element={
                        <ShellRoute scope="Notifications">
                          <NotificationsPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/pools"
                      element={
                        <ShellRoute scope="Talent Pools">
                          <TalentPoolsPage />
                        </ShellRoute>
                      }
                    />
                    <Route
                      path="/requisitions"
                      element={
                        <ShellRoute scope="Requisitions">
                          <RequisitionsPage />
                        </ShellRoute>
                      }
                    />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </BrowserRouter>
              </ToastProvider>
            </BlindModeProvider>
          </ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  )
}

export default App
