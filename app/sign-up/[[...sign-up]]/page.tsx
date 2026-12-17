import { SignUp } from '@clerk/nextjs';

import { AuthLayout } from '../../_auth/auth-layout';

export default function SignUpPage() {
  return (
    <AuthLayout>
      <SignUp />
    </AuthLayout>
  );
}
