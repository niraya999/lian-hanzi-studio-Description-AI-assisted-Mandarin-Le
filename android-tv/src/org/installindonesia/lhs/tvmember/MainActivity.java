package org.installindonesia.lhs.tvmember;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;

public final class MainActivity extends Activity {
    static final String HOST = "lhs.installindonesia.org";
    static final String HOME = "https://" + HOST + "/";
    static final String[] HASH = {"member", "music", "deity-library", "living-book"};
    static final String[] LABEL = {"Member", "Music", "Deity Library", "Living Book"};
    private final Button[] tabs = new Button[4];
    private WebView page;
    private LinearLayout nativeBar;
    private boolean foreground;
    private boolean manualBar;
    private int pageGeneration;

    private final Runnable watchMenu = new Runnable() {
        @Override public void run() {
            syncMenu();
            if (foreground && page != null) page.postDelayed(this, 750);
        }
    };

    private static boolean memberWorkspace(Uri uri) {
        String path=uri.getPath();
        return lhsPage(uri) && ("/".equals(path) || "/index.html".equals(path))
            && "member".equals(uri.getFragment()) && "1".equals(uri.getQueryParameter("tvMember"));
    }

    private void syncMenu() {
        if (!foreground || page == null || nativeBar == null) return;
        String url=page.getUrl();
        if (manualBar || url==null || !memberWorkspace(Uri.parse(url))) {
            nativeBar.setVisibility(View.VISIBLE);
            return;
        }
        final int generation=pageGeneration;
        page.evaluateJavascript(
            "Boolean(document.documentElement.dataset.lhsView==='member' && document.documentElement.dataset.lhsTvNav==='1' && document.getElementById('studioTabs') && document.getElementById('studioTabs').getClientRects().length)",
            value->{
                if (!foreground || page==null || generation!=pageGeneration || !url.equals(page.getUrl()) || manualBar) return;
                boolean ready="true".equals(value);
                if (ready && nativeBar.getVisibility()!=View.GONE) {
                    page.requestFocus();
                    page.evaluateJavascript("(()=>{const b=document.querySelector('#studioTabs [aria-current=true]');if(b)b.focus({preventScroll:true})})()",null);
                }
                nativeBar.setVisibility(ready?View.GONE:View.VISIBLE);
            });
    }
    private int selected;
    private String remoteScript;
    private boolean recovering;

    static boolean lhsPage(Uri uri) {
        if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost())) return false;
        if (uri.getUserInfo() != null || (uri.getPort() != -1 && uri.getPort() != 443)) return false;
        String path = uri.getPath();
        if ("/tv-member/".equals(path) && uri.getQueryParameter("pair")==null) return true;
        if (!"/".equals(path) && !"/index.html".equals(path)) return false;
        String fragment = uri.getFragment();
        return fragment == null || fragment.isEmpty() || "lhsPublicTitle".equals(fragment) ||
            "member".equals(fragment) || "music".equals(fragment) || "deity-library".equals(fragment) || "living-book".equals(fragment);
    }

    int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    int color(String hex) { return Color.parseColor(hex); }
    GradientDrawable chip(String fill, String edge, int width) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color(fill)); d.setCornerRadius(dp(9)); d.setStroke(dp(width), color(edge));
        return d;
    }
    private String script() {
        try (InputStream in = getAssets().open("remote.js");
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[1024];
            for (int n; (n = in.read(buf)) != -1;) out.write(buf, 0, n);
            return out.toString("UTF-8");
        } catch (Exception e) { return ""; }
    }
    private void open(int index) {
        selected = index; recovering = false; manualBar=false;
        for (int i=0;i<tabs.length;i++) tabs[i].setSelected(i==index);
        page.loadUrl(index==0 ? HOME+"tv-member/?app=1" : HOME+"#"+HASH[index]);
    }
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        remoteScript=script();
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(color("#141824"));
        LinearLayout bar = new LinearLayout(this);
        nativeBar=bar;
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(22), dp(9), dp(22), dp(9));
        bar.setBackgroundColor(color("#1b2232"));
        TextView brand = new TextView(this);
        brand.setText("蓮華書院  /  LHS TV");
        brand.setTextColor(color("#f0d7a2"));
        brand.setTextSize(18); brand.setTypeface(Typeface.SERIF, Typeface.BOLD);
        brand.setPadding(0,0,dp(18),0);
        bar.addView(brand);
        page = new WebView(this);
        page.setId(View.generateViewId());
        page.setFocusable(true); page.setFocusableInTouchMode(true);
        page.setBackgroundColor(color("#141824"));
        page.getSettings().setJavaScriptEnabled(true);
        page.getSettings().setDomStorageEnabled(true);
        page.getSettings().setAllowFileAccess(false);
        page.getSettings().setAllowContentAccess(false);
        page.getSettings().setSupportMultipleWindows(false);
        page.getSettings().setMediaPlaybackRequiresUserGesture(true);
        page.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(page,false);
        page.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                if (lhsPage(request.getUrl())) return false;
                Toast.makeText(MainActivity.this, "Open external features in the LHS browser or on your phone.", Toast.LENGTH_SHORT).show();
                return true;
            }
            @SuppressWarnings("deprecation")
            @Override public boolean shouldOverrideUrlLoading(WebView view,String url) {
                return !lhsPage(Uri.parse(url));
            }
            @Override public void doUpdateVisitedHistory(WebView view,String url,boolean reload) {
                if (!lhsPage(Uri.parse(url)) && !recovering) {
                    recovering=true;
                    view.post(() -> view.loadUrl(HOME+"tv-member/?app=1"));
                } else if (lhsPage(Uri.parse(url))) recovering=false;
            }
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon) {
                pageGeneration++;
                nativeBar.setVisibility(View.VISIBLE);
            }
            @Override public void onPageFinished(WebView view,String url) {
                if (lhsPage(Uri.parse(url))) {CookieManager.getInstance().flush();view.evaluateJavascript(remoteScript,null);syncMenu();}
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if(request.isForMainFrame()) Toast.makeText(MainActivity.this,"Could not load LHS. Check the connection and select a section again.",Toast.LENGTH_LONG).show();
            }
        });
        for(int i=0;i<tabs.length;i++){
            final int index=i;
            Button b=new Button(this);
            b.setId(View.generateViewId());
            b.setText(LABEL[i]); b.setAllCaps(false); b.setTextSize(15);
            b.setTextColor(color("#fff3d6")); b.setPadding(dp(14),0,dp(14),0);
            StateListDrawable ds=new StateListDrawable();
            ds.addState(new int[]{android.R.attr.state_focused},chip("#743a32","#ffd887",3));
            ds.addState(new int[]{android.R.attr.state_selected},chip("#542d2a","#bd9866",1));
            ds.addState(new int[]{},chip("#273247","#58627a",1));
            b.setBackground(ds);
            b.setOnClickListener(v->open(index));
            b.setOnKeyListener((v,key,event)->{
                if (key!=KeyEvent.KEYCODE_DPAD_DOWN) return false;
                if(event.getAction()==KeyEvent.ACTION_DOWN){
                    page.requestFocus();
                    page.evaluateJavascript("window.lhsTvFocus && window.lhsTvFocus()",null);
                }
                return true;
            });
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(dp(111),dp(48));
            lp.setMarginEnd(dp(9));
            bar.addView(b,lp);
            tabs[i]=b;
        }
        root.addView(bar);
        root.addView(page,new LinearLayout.LayoutParams(-1,0,1));
        setContentView(root);
        open(saved==null?0:Math.max(0,Math.min(3,saved.getInt("section",0))));
        tabs[selected].requestFocus();
    }
    @Override protected void onSaveInstanceState(Bundle bundle){
        bundle.putInt("section",selected); super.onSaveInstanceState(bundle);
    }
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if(page.hasFocus()){
            page.evaluateJavascript("(()=>{if(window.lhsTvCloseDialog&&window.lhsTvCloseDialog())return true;const b=document.querySelector('#studioTabs [data-tab=hub]');if(document.documentElement.dataset.lhsView==='member'&&b&&b.getClientRects().length&&b.getAttribute('aria-current')!=='true'){b.click();b.focus({preventScroll:true});return true}return false})()",
              value->{
                  if ("true".equals(value) || page==null) return;
                  manualBar=true;
                  nativeBar.setVisibility(View.VISIBLE);
                  tabs[selected].requestFocus();
              });
        } else super.onBackPressed();
    }
    @Override public void onWindowFocusChanged(boolean hasFocus){
        super.onWindowFocusChanged(hasFocus);
        if(hasFocus) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
    @Override protected void onResume(){super.onResume(); foreground=true; if(page!=null) {page.onResume(); page.removeCallbacks(watchMenu); page.post(watchMenu);}}
    @Override protected void onPause(){ foreground=false; if(page!=null) {page.removeCallbacks(watchMenu);CookieManager.getInstance().flush();page.onPause();} super.onPause();}
    @Override protected void onDestroy(){
        if(page!=null){page.removeCallbacks(watchMenu);page.stopLoading();page.destroy();page=null;}
        super.onDestroy();
    }
}
