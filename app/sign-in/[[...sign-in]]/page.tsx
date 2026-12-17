import { SignIn } from '@clerk/nextjs';

import { AuthLayout } from '../../_auth/auth-layout';

export default function SignInPage() {
  return (
    <AuthLayout>
      <SignIn />
    </AuthLayout>
  );
}
