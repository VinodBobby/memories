import { redirect } from "next/navigation"
import { createAuthServer } from "@/lib/auth/server"
import LoginForm from "@/components/auth/LoginForm"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ImageIcon, Share2, Heart } from "lucide-react"

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ registered?: string; confirm_email?: string; error?: string }>
}) {
  const auth = await createAuthServer()
  const {
    data: { user },
  } = await auth.auth.getUser()

  if (user) {
    redirect("/galleries")
  }

  const params = await searchParams
  const registered = params?.registered === "true"
  const confirmEmail = params?.confirm_email === "true"
  const oauthError = params?.error

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-4xl">
          <div className="grid md:grid-cols-2 gap-8 items-center">
            {/* Left side - Visual content */}
            <div className="hidden md:flex flex-col gap-8 items-center justify-center">
              <div className="space-y-3 text-center">
                <h1 className="text-5xl font-bold text-foreground">Memories</h1>
                <p className="text-lg text-muted-foreground font-medium">Capture, share, and celebrate your moments</p>
              </div>

              <div className="grid grid-cols-3 gap-4 w-full">
                <div className="flex flex-col items-center gap-3 p-4 bg-secondary rounded-lg border border-border">
                  <ImageIcon className="w-6 h-6 text-foreground" />
                  <span className="text-sm font-medium text-foreground">Upload</span>
                </div>
                <div className="flex flex-col items-center gap-3 p-4 bg-secondary rounded-lg border border-border">
                  <Share2 className="w-6 h-6 text-foreground" />
                  <span className="text-sm font-medium text-foreground">Share</span>
                </div>
                <div className="flex flex-col items-center gap-3 p-4 bg-secondary rounded-lg border border-border">
                  <Heart className="w-6 h-6 text-foreground" />
                  <span className="text-sm font-medium text-foreground">Cherish</span>
                </div>
              </div>

              <div className="p-6 bg-secondary rounded-lg border border-border">
                <p className="text-center text-muted-foreground italic">
                  {"Every photo tells a story. Let's celebrate yours together!"}
                </p>
              </div>
            </div>

            {/* Right side - Login form */}
            <div className="w-full">
              <Card>
                <CardHeader>
                  <CardTitle>Welcome Back</CardTitle>
                  <CardDescription>Sign in to continue sharing your memories</CardDescription>
                </CardHeader>

                <CardContent>
                  {oauthError && (
                    <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-5 text-sm">
                      <p className="font-semibold">Authentication Error</p>
                      <p className="mt-1">{decodeURIComponent(oauthError)}</p>
                    </div>
                  )}
                  {registered && !confirmEmail && (
                    <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg mb-5 text-sm">
                      Account created successfully! Please sign in.
                    </div>
                  )}
                  {confirmEmail && (
                    <div className="bg-primary/10 border border-primary/30 text-foreground px-4 py-3 rounded-lg mb-5 text-sm">
                      <p className="font-semibold">Email confirmation required</p>
                      <p className="mt-1 text-muted-foreground">
                        Please check your email and click the confirmation link to activate your account. Once
                        confirmed, you can sign in below.
                      </p>
                    </div>
                  )}
                  <LoginForm />
                </CardContent>
              </Card>

              <div className="md:hidden mt-8 text-center space-y-4">
                <p className="text-sm text-muted-foreground">Share your precious moments with friends and family</p>
                <div className="flex justify-center gap-4">
                  <ImageIcon className="w-6 h-6 text-foreground/60" />
                  <Share2 className="w-6 h-6 text-foreground/60" />
                  <Heart className="w-6 h-6 text-foreground/60" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="text-center py-6 text-sm text-muted-foreground">
        <p>© {new Date().getFullYear()} Memories. All moments matter.</p>
      </div>
    </div>
  )
}
