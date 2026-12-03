from random import randint
import pygame as g
g.init()
w, h = 800, 600
s = g.display.set_mode((w, h))
f, ef = g.font.SysFont("Arial", 28, 1), g.font.SysFont("Arial", 48, 1)
bs = [[r, randint(r, w - r), randint(h, h + 400), randint(2, 5), (randint(0, 255), randint(0, 255), randint(0, 255)), 1] for r in (randint(20, 45) for _ in range(25))]
p = e = 0
t0 = g.time.get_ticks()
k = g.time.Clock()
run = 1

while run:
    if g.key.get_pressed()[g.K_ESCAPE]: run = 0
    et = round((g.time.get_ticks() - t0) / 1000, 1)
    s.fill((135, 206, 235))
    g.draw.rect(s, (34, 139, 34), (0, h - 80, w, 80))
    
    for b in bs:
        if b[5]:
            b[2] -= b[3]
            if b[2] + b[0] < 0: b[5] = 0; e += 1
            g.draw.circle(s, b[4], (b[1], b[2]), b[0])
            
    s.blit(f.render(f"Popped: {p}", 1, (0,0,0)), (20, 20))
    s.blit(f.render(f"Time: {et}s", 1, (0,0,0)), (w - 160, 20))
    g.display.update()
    k.tick(30)
    
    for ev in g.event.get():
        if ev.type == g.MOUSEBUTTONDOWN:
            mx, my = g.mouse.get_pos()
            for b in bs:
                if b[5] and (mx - b[1])**2 + (my - b[2])**2 < b[0]**2:
                    b[5] = 0; p += 1
    if p + e == 25: run = 0

s.fill((135, 206, 235))
g.draw.rect(s, (34, 139, 34), (0, h - 80, w, 80))
m1, m2 = ef.render("GAME OVER!", 1, (0,0,0)), f.render(f"Final Score: {p} / 25 in {et}s", 1, (0,0,0))
s.blit(m1, (w//2 - m1.get_width()//2, h//2 - 60))
s.blit(m2, (w//2 - m2.get_width()//2, h//2 + 10))
g.display.update()
g.time.delay(3000)
g.quit()
