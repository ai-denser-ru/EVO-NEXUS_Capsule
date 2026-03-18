from playwright.sync_api import sync_playwright

def inspect():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        # Mobile Portrait size
        context = browser.new_context(viewport={'width': 375, 'height': 812}, user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 14_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.0.3 Mobile/15E148 Safari/604.1")
        page = context.new_page()
        page.goto('http://localhost:13337')
        
        # Click NAV
        page.wait_for_selector('#btn-nav')
        page.click('#btn-nav')
        
        # Click NEXUS_CORE (first button in nav list)
        page.wait_for_selector('.nav-btn[data-dest="core"]')
        page.click('.nav-btn[data-dest="core"]')
        
        # Wait for dashboard to render
        page.wait_for_selector('.dashboard-return-btn', timeout=5000)
        
        # Measure STATUS tab (short content)
        print("=== SHORT TAB (STATUS) ===")
        for selector in ['#location-view', '#location-title', '.dashboard-nav', '.tab-content', '.dashboard-return-btn']:
            box = page.locator(selector).bounding_box()
            print(f"{selector}: {box}")
            
        # Click ROADMAP tab (tall content)
        page.click('.dash-tab[data-tab="roadmap"]')
        page.wait_for_timeout(500)
        
        print("\n=== TALL TAB (ROADMAP) ===")
        for selector in ['#location-view', '#location-title', '.dashboard-nav', '.tab-content', '.dashboard-return-btn']:
            box = page.locator(selector).bounding_box()
            print(f"{selector}: {box}")

        browser.close()

if __name__ == '__main__':
    inspect()
