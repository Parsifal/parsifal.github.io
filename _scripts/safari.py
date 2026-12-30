"""Check actual portrait pixels on a cold and warm visit in macOS Safari."""

from selenium import webdriver
from selenium.webdriver.support.ui import WebDriverWait

from check_layout import serve


def snapshot(driver):
    return driver.execute_script("""
        const canvas = document.querySelector('.portrait canvas');
        if (!canvas || canvas.hidden || !canvas.offsetWidth) return null;
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        let sum = 0;
        for (let i = 3; i < pixels.length; i += 4) sum += pixels[i];
        return sum;
    """)


with serve(".") as url, webdriver.Safari() as browser:
    print("Safari", browser.capabilities["browserVersion"])
    wait = WebDriverWait(browser, 8, poll_frequency=.1)
    for visit in ("cold", "warm"):
        browser.get(url)
        initial = wait.until(snapshot)
        wait.until(lambda driver: driver.execute_script("return document.documentElement.classList.contains('assembled')"))
        after = wait.until(snapshot)
        wait.until(lambda driver: snapshot(driver) not in (None, 0, after))
        print("Safari", visit, "PASS", initial, after)
