import { Link } from "wouter";
import { CandlestickChart, Twitter, Github, MessageCircle } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-border/50 bg-card/20 backdrop-blur-sm">
      <div className="container mx-auto px-4 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-10">
          <div className="md:col-span-2">
            <Link href="/" className="flex items-center gap-2 mb-4">
              <div className="h-8 w-8 rounded-lg bg-primary/20 border border-primary/30 flex items-center justify-center">
                <CandlestickChart className="h-4 w-4 text-primary" />
              </div>
              <span className="font-black text-lg tracking-tighter">ZEB<span className="text-primary">VIX</span></span>
            </Link>
            <p className="text-sm text-muted-foreground max-w-xs leading-relaxed">
              Institutional-grade crypto exchange. Sub-2ms execution, cold storage security, deep liquidity.
            </p>
            <div className="flex items-center gap-3 mt-5">
              {[
                { icon: Twitter, href: "#" },
                { icon: Github, href: "#" },
                { icon: MessageCircle, href: "#" },
              ].map(({ icon: Icon, href }, i) => (
                <a key={i} href={href} className="h-8 w-8 rounded-lg bg-muted hover:bg-muted/80 border border-border/50 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors">
                  <Icon className="h-3.5 w-3.5" />
                </a>
              ))}
            </div>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-4">Products</h4>
            <div className="space-y-3">
              {[
                { label: "Spot Trading", href: "/trade/BTCUSDT" },
                { label: "Markets", href: "/markets" },
                { label: "Portfolio", href: "/portfolio" },
                { label: "Wallet", href: "/wallet" },
              ].map(l => (
                <Link key={l.label} href={l.href} className="block text-sm text-muted-foreground hover:text-foreground transition-colors">{l.label}</Link>
              ))}
            </div>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-4">Company</h4>
            <div className="space-y-3">
              {["About", "Blog", "Careers", "Terms of Service", "Privacy Policy"].map(l => (
                <Link key={l} href="#" className="block text-sm text-muted-foreground hover:text-foreground transition-colors">{l}</Link>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t border-border/50 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">© 2026 Zebvix Exchange. All rights reserved.</p>
          <div className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs text-muted-foreground">All systems operational</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
