import { redirect } from "next/navigation"
import { createAuthServer } from "@/lib/auth/server"
import ResetPasswordForm from "@/components/auth/ResetPasswordForm"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export default async function ResetPasswordPage() {
  const auth = await createAuthServer()
  const {
    data: { user },
  } = await auth.auth.getUser()

  if (user) {
    redirect("/galleries")
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <Card>
            <CardHeader>
              <CardTitle>Reset Password</CardTitle>
              <CardDescription>Enter your new password below</CardDescription>
            </CardHeader>

            <CardContent>
              <ResetPasswordForm />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

