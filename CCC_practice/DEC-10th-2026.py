# N = int(input())

# for x in range(N):
#     a,b = map(int, input().split())
#     print(a+b)

# CCC '23 J1 - Deliv-e-droid
'''
P = int(input())
C = int(input())

score = P*50 - C * 10 + (500 if P > C else 0)

print(score)
'''

# CCC '12 J2 - Sounds fishy!
'''
a = int(input())
b = int(input())
c = int(input())
d = int(input())


if a > b > c > d:
    print("Fish Diving")
elif a < b < c < d: 
    print("Fish Rising")
elif a == b == c == d:
    print("Fish At Constant Depth")
else:
    print("No Fish")
'''

#CCC '26 J3 - Creative Candy Consumption
'''
N = input().strip()
M = input().strip()

eatN = 0
eatM = 0
i = 0
j = 0

while i < len(N) and j < len(M):
    if N[i] == M[j]:
        eatN += 1
        eatM += 1
        i += 1
        j += 1
    elif (N[i] == "R" and M[j] == "G") or (N[i] == "G" and M[j] == "B") or (N[i] == "B" and M[j] == "R"):
        eatN += 1
        j += 1  
    else:
        eatM += 1
        i += 1  

eatN += len(N) - i
eatM += len(M) - j

print(eatN)
print(eatM)
'''
# CCC '05 J5 - Bananas
list = []

while True:
  word = input().strip()
  list.append(word)
  if word == "X":
    break

print(list)
