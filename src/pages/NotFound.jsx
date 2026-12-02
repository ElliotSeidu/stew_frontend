import { Button, EmptyState } from "../components/ui";
import { Compass } from "lucide-react";
import { useAuth } from "../context/Providers";

export default function NotFound() {
    const { user } = useAuth();
    const homePath =
        user?.accountType === "vendor"
            ? "/app/vendor"
            : user?.isAdmin
              ? "/app/admin"
              : "/app";
    return (
        <div id="main" role="main" tabIndex={-1} className="grid min-h-dvh place-items-center p-4 outline-none">
            <EmptyState
                icon={Compass}
                title="Page not found"
                text="That page doesn't exist or has moved."
                action={<Button to={homePath}>Go to STEW</Button>}
            />
        </div>
    );
}
