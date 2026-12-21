import RequireAuth from "@/components/RequireAuth";
import ProfileForm from "@/components/settings/ProfileForm";
import SecuritySettings from "@/components/settings/SecuritySettings";

export default function SettingsPage() {
  return (
    <div className="max-w-3xl space-y-6 p-4 md:p-6">
      <h1 className="text-2xl font-bold">Settings</h1>
      <RequireAuth>
        {(user) => (
          <>
            <ProfileForm user={user} />
            <SecuritySettings />
          </>
        )}
      </RequireAuth>
    </div>
  );
}
