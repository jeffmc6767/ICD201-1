#########################################
# File Name: PopTheBalloon.py
# Description: Balloon popping game using lists
# Author: ICS2O
# Date: 30/04/2023
#########################################
# DEF stuff
from math import sqrt
from random import randint
import pygame

pygame.init()
WIDTH = 800
HEIGHT = 600
gameWindow = pygame.display.set_mode((WIDTH, HEIGHT))
pygame.display.set_caption("Pop the Balloons!")

# Colours
WHITE = (255, 255, 255)
BLACK = (0, 0, 0)
SKY_BLUE = (135, 206, 235)
GRASS_GREEN = (34, 139, 34)
OUTLINE = 0

# Fonts 
font = pygame.font.SysFont("Arial", 28, bold=True)
endFont = pygame.font.SysFont("Arial", 48, bold=True)

# ---------------------------------------#
# functions                             #
# ---------------------------------------#
def distance(x1, y1, x2, y2):
    return sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2)

def redrawGameWindow():
    gameWindow.fill(SKY_BLUE)
    pygame.draw.rect(gameWindow, GRASS_GREEN, (0, HEIGHT - 80, WIDTH, 80))

    for i in range(NUM_BALLOONS):
        if balloonVISIBLE[i]:
            pygame.draw.circle(
                gameWindow,
                balloonCLR[i],
                (balloonX[i], balloonY[i]),
                balloonR[i],
                OUTLINE,
            )

    scoreText = font.render("Popped: " + str(poppedCount), True, BLACK)
    timerText = font.render("Time: " + str(elapsedTime) + "s", True, BLACK)
    gameWindow.blit(scoreText, (20, 20))
    gameWindow.blit(timerText, (WIDTH - 160, 20))

    pygame.display.update()

# ---------------------------------------#
# main program                          #
# ---------------------------------------#
NUM_BALLOONS = 25  

balloonX = []
balloonY = []
balloonR = []
balloonSPEED = []
balloonCLR = []
balloonVISIBLE = []  

for i in range(NUM_BALLOONS):
    r = randint(20, 45)
    balloonR.append(r)
    balloonX.append(randint(r, WIDTH - r))
    balloonY.append(randint(HEIGHT, HEIGHT + 400))  
    balloonSPEED.append(randint(2, 5))
    balloonCLR.append((randint(0, 255), randint(0, 255), randint(0, 255)))
    balloonVISIBLE.append(True)

poppedCount = 0
escapedCount = 0
startTicks = pygame.time.get_ticks()  
elapsedTime = 0

clock = pygame.time.Clock()
FPS = 30
inPlay = True

############################################# MAIN LOOP
while inPlay:
    keys = pygame.key.get_pressed()
    if keys[pygame.K_ESCAPE]:
        inPlay = False  

    elapsedTime = round((pygame.time.get_ticks() - startTicks) / 1000, 1)

    redrawGameWindow()
    clock.tick(FPS)

    for i in range(NUM_BALLOONS):
        if balloonVISIBLE[i]:
            balloonY[i] = balloonY[i] - balloonSPEED[i]

            if balloonY[i] + balloonR[i] < 0:
                balloonVISIBLE[i] = False
                escapedCount += 1

    for event in pygame.event.get():

        if event.type == pygame.MOUSEBUTTONDOWN:
            (cursorX, cursorY) = pygame.mouse.get_pos()
            for i in range(NUM_BALLOONS):
                if balloonVISIBLE[i] and distance(cursorX, cursorY, balloonX[i], balloonY[i]) < balloonR[i]:
                    balloonVISIBLE[i] = False  
                    poppedCount += 1           
                    print("Balloons popped:", poppedCount)

    if poppedCount + escapedCount == NUM_BALLOONS:
        inPlay = False

        ########3######33#3##3# end loop 

gameWindow.fill(SKY_BLUE)
pygame.draw.rect(gameWindow, GRASS_GREEN, (0, HEIGHT - 80, WIDTH, 80))

# End message
endMsg = endFont.render("GAME OVER!", True, BLACK)
finalScore = font.render(f"Final Score: {poppedCount} / {NUM_BALLOONS} popped in {elapsedTime}s", True, BLACK)

gameWindow.blit(endMsg, (WIDTH // 2 - endMsg.get_width() // 2, HEIGHT // 2 - 60))
gameWindow.blit(finalScore, (WIDTH // 2 - finalScore.get_width() // 2, HEIGHT // 2 + 10))
pygame.display.update()

pygame.time.delay(3000)  
pygame.quit()