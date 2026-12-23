import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export default function ResetPasswordPage() {
  return (
    <AuthCardShell
      title="Reset password"
      description="Enter your registered administrator email to receive a password recovery link."
    >
      <ResetPasswordForm />
    </AuthCardShell>
  );
}
