import { lazy, Suspense, type ReactNode } from "react";
import { ErrorBoundary, OfflineBanner } from "./components/ErrorBoundary";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import { Loading } from "./components/ui";
import { PublicLayout } from "./layouts/PublicLayout";
import { StaffLayout, homeFor } from "./layouts/StaffLayout";
import type { Role } from "./lib/types";
import Home from "./pages/public/Home";

const Assistant = lazy(() => import("./pages/public/Assistant"));
const FindDoctor = lazy(() => import("./pages/public/FindDoctor"));
const DoctorProfile = lazy(() => import("./pages/public/DoctorProfile"));
const Voice = lazy(() => import("./pages/public/Voice"));
const Queue = lazy(() => import("./pages/public/Queue"));
const Services = lazy(() => import("./pages/public/Services"));
const About = lazy(() => import("./pages/public/About"));
const Contact = lazy(() => import("./pages/public/Contact"));
const SignIn = lazy(() => import("./pages/public/SignIn"));
const MyBookings = lazy(() => import("./pages/public/MyBookings"));
const Profile = lazy(() => import("./pages/public/Profile"));

const StaffLogin = lazy(() => import("./pages/staff/Login"));
const Overview = lazy(() => import("./pages/staff/admin/Overview"));
const MlDashboard = lazy(() => import("./pages/staff/admin/MlDashboard"));
const LiveOpd = lazy(() => import("./pages/staff/LiveOpd"));
const Appointments = lazy(() => import("./pages/staff/Appointments"));
const Patients = lazy(() => import("./pages/staff/Patients"));
const Notifications = lazy(() => import("./pages/staff/Notifications"));
const Doctors = lazy(() => import("./pages/staff/admin/Doctors"));
const Leaves = lazy(() => import("./pages/staff/admin/Leaves"));
const Chatbot = lazy(() => import("./pages/staff/admin/Chatbot"));
const Settings = lazy(() => import("./pages/staff/admin/Settings"));
const Revenue = lazy(() => import("./pages/staff/admin/Revenue"));
const ServicesAdmin = lazy(() => import("./pages/staff/admin/ServicesAdmin"));
const Calendar = lazy(() => import("./pages/staff/admin/Calendar"));
const Payments = lazy(() => import("./pages/staff/admin/Payments"));
const Payouts = lazy(() => import("./pages/staff/admin/Payouts"));
const Counter = lazy(() => import("./pages/staff/cashier/Counter"));
const DoctorToday = lazy(() => import("./pages/staff/doctor/Today"));
const DoctorSession = lazy(
  () => import("./pages/staff/doctor/SessionPatients"),
);
const DoctorPatient = lazy(() => import("./pages/staff/doctor/PatientHistory"));
const DoctorLeave = lazy(() => import("./pages/staff/doctor/LeaveRequest"));
const DoctorProfileStaff = lazy(() => import("./pages/staff/doctor/MyProfile"));
const DoctorPayouts = lazy(() => import("./pages/staff/doctor/MyPayouts"));

function RequirePatient({ children }: { children: ReactNode }) {
  const { patient, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <Loading className="py-24" />;
  if (!patient)
    return (
      <Navigate
        to={`/signin?next=${encodeURIComponent(loc.pathname)}`}
        replace
      />
    );
  return <>{children}</>;
}

function RequireStaff({
  roles,
  children,
}: {
  roles?: Role[];
  children: ReactNode;
}) {
  const { staff, ready } = useAuth();
  if (!ready) return <Loading className="py-24" />;
  if (!staff) return <Navigate to="/staff/login" replace />;
  if (roles && staff.role !== "ADMIN" && !roles.includes(staff.role))
    return <Navigate to={homeFor(staff.role)} replace />;
  return <>{children}</>;
}

function StaffHome() {
  const { staff } = useAuth();
  return <Navigate to={staff ? homeFor(staff.role) : "/staff/login"} replace />;
}

const S = (roles: Role[] | undefined, el: ReactNode) => (
  <RequireStaff roles={roles}>{el}</RequireStaff>
);

export default function App() {
  const location = useLocation();
  return (
    <ErrorBoundary resetKey={location.pathname}>
      <OfflineBanner />
      <Suspense fallback={<Loading className="py-24" />}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<Home />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="doctors" element={<FindDoctor />} />
            <Route path="doctors/:id" element={<DoctorProfile />} />
            <Route path="voice" element={<Voice />} />
            <Route path="queue" element={<Queue />} />
            <Route path="services" element={<Services />} />
            <Route path="about" element={<About />} />
            <Route path="contact" element={<Contact />} />
            <Route path="signin" element={<SignIn />} />
            <Route
              path="my/bookings"
              element={
                <RequirePatient>
                  <MyBookings />
                </RequirePatient>
              }
            />
            <Route
              path="my/profile"
              element={
                <RequirePatient>
                  <Profile />
                </RequirePatient>
              }
            />
          </Route>

          <Route path="staff/login" element={<StaffLogin />} />
          <Route path="staff" element={S(undefined, <StaffLayout />)}>
            <Route index element={<StaffHome />} />
            <Route path="overview" element={S(["ADMIN"], <Overview />)} />
            <Route path="ml" element={S(["ADMIN"], <MlDashboard />)} />
            <Route path="opd" element={S(["RECEPTIONIST"], <LiveOpd />)} />
            <Route
              path="appointments"
              element={S(["RECEPTIONIST", "CASHIER"], <Appointments />)}
            />
            <Route
              path="patients"
              element={S(["RECEPTIONIST"], <Patients />)}
            />
            <Route
              path="notifications"
              element={S(["RECEPTIONIST"], <Notifications />)}
            />
            <Route path="doctors" element={S(["ADMIN"], <Doctors />)} />
            <Route path="leaves" element={S(["ADMIN"], <Leaves />)} />
            <Route path="chatbot" element={S(["ADMIN"], <Chatbot />)} />
            <Route path="settings" element={S(["ADMIN"], <Settings />)} />
            <Route path="revenue" element={S(["ADMIN"], <Revenue />)} />
            <Route path="services" element={S(["ADMIN"], <ServicesAdmin />)} />
            <Route path="calendar" element={S(["ADMIN"], <Calendar />)} />
            <Route path="payments" element={S(["ADMIN"], <Payments />)} />
            <Route path="payouts" element={S(["ADMIN"], <Payouts />)} />
            <Route path="counter" element={S(["CASHIER"], <Counter />)} />
            <Route
              path="doctor/today"
              element={S(["DOCTOR"], <DoctorToday />)}
            />
            <Route
              path="doctor/session/:id"
              element={S(["DOCTOR"], <DoctorSession />)}
            />
            <Route
              path="doctor/patient/:id"
              element={S(["DOCTOR"], <DoctorPatient />)}
            />
            <Route
              path="doctor/leave"
              element={S(["DOCTOR"], <DoctorLeave />)}
            />
            <Route
              path="doctor/profile"
              element={S(["DOCTOR"], <DoctorProfileStaff />)}
            />
            <Route
              path="doctor/payouts"
              element={S(["DOCTOR"], <DoctorPayouts />)}
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
